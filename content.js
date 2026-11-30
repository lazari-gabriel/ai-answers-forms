(() => {
  if (window.__AI_FORMS_SOLVER_LOADED__) return;
  window.__AI_FORMS_SOLVER_LOADED__ = true;

  const state = {
    isLoading: false,
    answersVisible: true,
    questionsById: new Map(),
    answersById: new Map(),
    autoAppliedIds: new Set(),
    fillQueue: Promise.resolve(),
    lastActionTimestamps: {
      GET_ANSWERS: 0,
      TOGGLE_ANSWERS: 0
    },
    toastTimer: null
  };

  function applyVisualPreferences(theme, compactMode) {
    const validThemes = ["purple", "dark", "emerald", "ocean", "minimal"];
    const safeTheme = validThemes.includes(theme) ? theme : "purple";
    document.documentElement.setAttribute("data-ai-forms-theme", safeTheme);
    document.documentElement.classList.toggle("ai-forms-compact", Boolean(compactMode));
  }

  const settingsStorage = chrome.storage.sync || chrome.storage.local;

  // Carrega aparência salva imediatamente
  settingsStorage.get(["theme", "compactMode"]).then((stored) => {
    applyVisualPreferences(stored.theme || "purple", Boolean(stored.compactMode));
  });

  // Atualiza tema e modo compacto em tempo real quando o usuário altera no popup ou sincroniza
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync" && areaName !== "local") return;
    if (changes.theme || changes.compactMode) {
      settingsStorage.get(["theme", "compactMode"]).then((stored) => {
        applyVisualPreferences(stored.theme || "purple", Boolean(stored.compactMode));
      });
    }
  });

  function isDuplicateTrigger(action) {
    const now = Date.now();
    const prev = state.lastActionTimestamps[action] || 0;
    if (now - prev < 350) {
      return true;
    }
    state.lastActionTimestamps[action] = now;
    return false;
  }

  function showToast(text, type = "info", duration = 2600) {
    let toast = document.getElementById("ai-forms-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ai-forms-toast";
      toast.className = "ai-forms-toast";
      toast.setAttribute("translate", "no");
      toast.innerHTML = `<span class="ai-forms-toast-dot"></span><span class="ai-forms-toast-msg"></span>`;
      document.body.appendChild(toast);
    }

    toast.classList.remove("error", "success", "visible");
    if (type === "error" || type === "success") {
      toast.classList.add(type);
    }
    toast.querySelector(".ai-forms-toast-msg").textContent = text;

    requestAnimationFrame(() => {
      toast.classList.add("visible");
    });

    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
    }
    state.toastTimer = setTimeout(() => {
      toast.classList.remove("visible");
    }, duration);
  }

  function showSubtleIndicator(text = "", mode = "loading", autoHideMs = 0) {
    let el = document.getElementById("ai-forms-subtle-indicator");
    if (!el) {
      el = document.createElement("div");
      el.id = "ai-forms-subtle-indicator";
      el.className = "ai-forms-subtle-indicator";
      el.setAttribute("translate", "no");
      el.innerHTML = `<span class="ai-forms-subtle-dot"></span><span class="ai-forms-subtle-text"></span>`;
      document.body.appendChild(el);
    }

    el.classList.remove("done", "error");
    if (mode === "done") el.classList.add("done");
    if (mode === "error") el.classList.add("error");

    const txtEl = el.querySelector(".ai-forms-subtle-text");
    txtEl.textContent = text;
    txtEl.style.display = text ? "inline" : "none";

    requestAnimationFrame(() => {
      el.classList.add("visible");
    });

    if (state.subtleTimer) {
      clearTimeout(state.subtleTimer);
      state.subtleTimer = null;
    }
    if (autoHideMs > 0) {
      state.subtleTimer = setTimeout(() => {
        el.classList.remove("visible");
      }, autoHideMs);
    }
  }

  function hideSubtleIndicator() {
    const el = document.getElementById("ai-forms-subtle-indicator");
    if (el) {
      el.classList.remove("visible");
    }
    if (state.subtleTimer) {
      clearTimeout(state.subtleTimer);
      state.subtleTimer = null;
    }
  }

  function cleanText(str) {
    return (str || "")
      .replace(/\s+/g, " ")
      .replace(/\s*\*\s*$/, "")
      .trim();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isMicrosoftForms() {
    return /(^|\.)(forms\.office\.com|forms\.microsoft\.com|forms\.cloud\.microsoft)$/i.test(
      window.location.hostname
    );
  }

  function getFormMeta() {
    if (isMicrosoftForms()) {
      const titleEl =
        document.querySelector('[data-automation-id="formTitle"]') ||
        document.querySelector('[role="heading"][aria-level="1"]') ||
        document.querySelector("h1");
      const descEl =
        document.querySelector('[data-automation-id="formSubTitle"]') ||
        document.querySelector('[data-automation-id="formDescription"]');
      return {
        formTitle: cleanText(titleEl?.textContent || document.title),
        formDescription: cleanText(descEl?.textContent || "")
      };
    }

    const titleEl =
      document.querySelector('[role="heading"][aria-level="1"]') ||
      document.querySelector(".F9yp7e") ||
      document.querySelector("h1");
    const descEl = document.querySelector(".cBGGJ") || document.querySelector(".N0gd6");
    return {
      formTitle: cleanText(titleEl?.textContent || document.title),
      formDescription: cleanText(descEl?.textContent || "")
    };
  }

  function extractOptionText(el) {
    const dataVal =
      el.getAttribute("data-value") || el.getAttribute("data-answer-value");
    if (dataVal && dataVal !== "__other_option__") {
      return cleanText(dataVal);
    }
    const aria = el.getAttribute("aria-label");
    if (aria) {
      return cleanText(aria);
    }
    const labelContainer =
      el.closest("label") ||
      el.closest(".docssharedWizToggleLabeledContainer") ||
      el.parentElement;
    if (labelContainer) {
      const span =
        labelContainer.querySelector(".aDTYNe") ||
        labelContainer.querySelector(".ulDsOb") ||
        labelContainer.querySelector("span");
      if (span && cleanText(span.textContent)) {
        return cleanText(span.textContent);
      }
      return cleanText(labelContainer.textContent);
    }
    return "";
  }

  function extractMicrosoftOptionText(el) {
    const choiceWrap =
      el.closest('[data-automation-id="choiceItem"]') ||
      el.closest('[data-automation-id="radioChoice"]') ||
      el.closest('[data-automation-id="checkboxChoice"]') ||
      el.closest("label");

    if (choiceWrap) {
      const explicitLabel =
        choiceWrap.querySelector('[data-automation-id="ai-choice-text-label"]') ||
        choiceWrap.querySelector(".text-format-content") ||
        choiceWrap.querySelector("span.text-format-content");
      if (explicitLabel && cleanText(explicitLabel.textContent)) {
        return cleanText(explicitLabel.textContent);
      }
      const labelText = cleanText(choiceWrap.textContent);
      if (labelText) return labelText;
    }

    const valAttr = el.getAttribute("value");
    if (valAttr && valAttr.toLowerCase() !== "on") {
      return cleanText(valAttr);
    }

    const aria = el.getAttribute("aria-label");
    if (aria) return cleanText(aria);

    return cleanText(el.textContent || "");
  }

  function getOptionHighlightTarget(el) {
    return (
      el.closest('[data-automation-id="choiceItem"]') ||
      el.closest('[data-automation-id="radioChoice"]') ||
      el.closest('[data-automation-id="checkboxChoice"]') ||
      el.closest("label") ||
      el.closest(".docssharedWizToggleLabeledContainer") ||
      el.closest(".nWQGrd") ||
      el.closest(".eBFwI") ||
      el
    );
  }

  function extractMicrosoftQuestions() {
    let candidates = Array.from(
      document.querySelectorAll('[data-automation-id="questionItem"]')
    );
    if (candidates.length === 0) {
      candidates = Array.from(
        document.querySelectorAll('[data-automation-id="questionWrapper"]')
      );
    }
    if (candidates.length === 0) {
      const titles = Array.from(
        document.querySelectorAll('[data-automation-id="questionTitle"]')
      );
      candidates = titles
        .map((t) => t.closest('[role="group"]') || t.parentElement?.parentElement || t.parentElement)
        .filter((el, idx, arr) => el && arr.indexOf(el) === idx);
    }

    const extracted = [];
    state.questionsById.clear();

    candidates.forEach((container) => {
      const titleRoot =
        container.querySelector('[data-automation-id="questionTitle"]') ||
        container.querySelector('[role="heading"]') ||
        container.querySelector("h2, h3");

      const titleFormattedEls = titleRoot
        ? Array.from(titleRoot.querySelectorAll(".text-format-content"))
        : [];
      const titleFormattedText = titleFormattedEls
        .map((el) => cleanText(el.textContent))
        .filter(Boolean)
        .join(" ");
      const title = cleanText(titleFormattedText || titleRoot?.textContent || "");
      if (!title) return;

      const descEl = container.querySelector('[data-automation-id="questionSubTitle"]');
      const description = cleanText(descEl?.textContent || "");

      const table = container.querySelector("table");
      const tableRadioRows = table
        ? Array.from(table.querySelectorAll("tbody tr, tr")).filter(
            (tr) => tr.querySelectorAll('input[type="radio"], [role="radio"]').length > 0
          )
        : [];
      const radioGroups = Array.from(container.querySelectorAll('[role="radiogroup"]'));
      const nativeCheckboxes = Array.from(container.querySelectorAll('input[type="checkbox"]'));
      const roleCheckboxes = Array.from(container.querySelectorAll('[role="checkbox"]'));
      const checkboxes = nativeCheckboxes.length > 0 ? nativeCheckboxes : roleCheckboxes;

      const nativeRadios = Array.from(container.querySelectorAll('input[type="radio"]'));
      const roleRadios = Array.from(container.querySelectorAll('[role="radio"]'));
      const radios = nativeRadios.length > 0 ? nativeRadios : roleRadios;

      const nativeSelect = container.querySelector("select");
      const customDropdown = container.querySelector(
        '[role="combobox"], [aria-haspopup="listbox"], [role="listbox"], [data-automation-id*="dropdown"]'
      );
      const textarea = container.querySelector("textarea");
      const textInput = container.querySelector(
        'input[data-automation-id="textInput"], input[type="text"], input[type="email"], input[type="number"], input[type="url"], input[type="date"], input[type="time"], input:not([type])'
      );

      let type = null;
      let options = [];
      let optionElements = [];
      let rows = [];
      let columns = [];
      let gridRowElements = [];
      let inputElement = null;
      let listboxElement = null;
      let selectElement = null;

      if (tableRadioRows.length > 0) {
        type = "grid_radio";
        const headerCells = Array.from(
          table.querySelectorAll("thead th, thead td, tr:first-child th")
        )
          .map((th) => cleanText(th.textContent))
          .filter(Boolean);
        columns = headerCells;

        tableRadioRows.forEach((tr) => {
          const rowRadios = Array.from(tr.querySelectorAll('input[type="radio"], [role="radio"]'));
          if (rowRadios.length === 0) return;
          const firstCell = tr.querySelector("th, td");
          const rowLabel =
            cleanText(firstCell?.textContent || "") ||
            cleanText(tr.getAttribute("aria-label") || "") ||
            `Linha ${rows.length + 1}`;
          if (columns.length === 0) {
            columns = rowRadios.map(
              (r, idx) => extractMicrosoftOptionText(r) || `Coluna ${idx + 1}`
            );
          }
          rows.push(rowLabel);
          gridRowElements.push(rowRadios);
        });
      } else if (radioGroups.length > 1) {
        type = "grid_radio";
        radioGroups.forEach((rg) => {
          const rowRadios = Array.from(rg.querySelectorAll('input[type="radio"], [role="radio"]'));
          if (rowRadios.length === 0) return;
          const rowLabel =
            cleanText(rg.getAttribute("aria-label") || "") || `Linha ${rows.length + 1}`;
          if (columns.length === 0) {
            columns = rowRadios.map(
              (r, idx) => extractMicrosoftOptionText(r) || `Coluna ${idx + 1}`
            );
          }
          rows.push(rowLabel);
          gridRowElements.push(rowRadios);
        });
      } else if (checkboxes.length > 0) {
        type = "checkbox";
        checkboxes.forEach((cb) => {
          const text = extractMicrosoftOptionText(cb);
          if (text) {
            options.push(text);
            optionElements.push(cb);
          }
        });
      } else if (radios.length > 0) {
        const rawTexts = radios.map((r) => extractMicrosoftOptionText(r));
        const allNumeric =
          radios.length >= 2 && rawTexts.every((t) => /^\d+$/.test(t));
        const leftLabel = cleanText(
          container.querySelector('[data-automation-id="npsLeftLabel"]')?.textContent || ""
        );
        const rightLabel = cleanText(
          container.querySelector('[data-automation-id="npsRightLabel"]')?.textContent || ""
        );

        type = allNumeric ? "linear_scale" : "multiple_choice";
        radios.forEach((r, idx) => {
          let text = rawTexts[idx];
          if (!text) return;
          if (type === "linear_scale") {
            if (idx === 0 && leftLabel) text = `${text} (${leftLabel})`;
            if (idx === radios.length - 1 && rightLabel) text = `${text} (${rightLabel})`;
          }
          options.push(text);
          optionElements.push(r);
        });
      } else if (nativeSelect) {
        type = "dropdown";
        selectElement = nativeSelect;
        Array.from(nativeSelect.options).forEach((opt, idx) => {
          const val = cleanText(opt.textContent || opt.value);
          if (!val || (idx === 0 && !opt.value)) return;
          options.push(val);
          optionElements.push(opt);
        });
      } else if (customDropdown) {
        type = "dropdown";
        listboxElement = customDropdown;
        const rawOpts = Array.from(container.querySelectorAll('[role="option"]'));
        rawOpts.forEach((opt) => {
          const val = cleanText(opt.getAttribute("data-value") || opt.textContent);
          if (!val) return;
          options.push(val);
          optionElements.push(opt);
        });
      } else if (textarea) {
        type = "paragraph";
        inputElement = textarea;
      } else if (textInput) {
        type = "short_text";
        inputElement = textInput;
      }

      if (!type) return;

      const id = `q-${extracted.length}`;
      const questionRecord = {
        id,
        type,
        title,
        description,
        options,
        rows,
        columns,
        container,
        optionElements,
        gridRowElements,
        inputElement,
        listboxElement,
        selectElement
      };

      state.questionsById.set(id, questionRecord);
      extracted.push({
        id,
        type,
        title,
        description,
        options,
        rows,
        columns
      });
    });

    return extracted;
  }

  function extractQuestions() {
    if (isMicrosoftForms()) {
      return extractMicrosoftQuestions();
    }
    const allListItems = Array.from(document.querySelectorAll('form [role="listitem"]'));
    const topLevelItems = allListItems.filter((item) => {
      const parentItem = item.parentElement?.closest('[role="listitem"]');
      return !parentItem;
    });

    const candidates =
      topLevelItems.length > 0
        ? topLevelItems
        : Array.from(document.querySelectorAll(".Qr7Oae"));

    const extracted = [];
    state.questionsById.clear();

    candidates.forEach((container) => {
      const headingEl =
        container.querySelector('[role="heading"]') ||
        container.querySelector(".HoXoMd") ||
        container.querySelector(".M7eMe");

      const title = cleanText(headingEl?.textContent || "");
      if (!title) return;

      const descEl = container.querySelector(".gubaDc");
      const description = cleanText(descEl?.textContent || "");

      const radioGroups = Array.from(container.querySelectorAll('[role="radiogroup"]'));
      const checkboxes = Array.from(container.querySelectorAll('[role="checkbox"]'));
      const listbox = container.querySelector('[role="listbox"]');
      const textarea = container.querySelector("textarea");
      const textInput = container.querySelector(
        'input[type="text"], input[type="email"], input[type="number"], input[type="url"], input[type="date"], input[type="time"]'
      );

      let type = null;
      let options = [];
      let optionElements = [];
      let rows = [];
      let columns = [];
      let gridRowElements = [];
      let inputElement = null;
      let listboxElement = null;

      if (radioGroups.length > 1) {
        type = "grid_radio";
        const colHeaders = Array.from(
          container.querySelectorAll(".ssX1Bd .V4d7Ke, .EzyPc .V4d7Ke")
        )
          .map((el) => cleanText(el.textContent))
          .filter(Boolean);

        columns = colHeaders;
        radioGroups.forEach((rg) => {
          const rowLabel =
            cleanText(rg.getAttribute("aria-label")) ||
            cleanText(rg.querySelector(".V4d7Ke")?.textContent || "");
          const rowRadios = Array.from(rg.querySelectorAll('[role="radio"]'));
          if (columns.length === 0 && rowRadios.length > 0) {
            columns = rowRadios.map((r, idx) => extractOptionText(r) || `Coluna ${idx + 1}`);
          }
          rows.push(rowLabel || `Linha ${rows.length + 1}`);
          gridRowElements.push(rowRadios);
        });
      } else if (checkboxes.length > 0) {
        const gridGroups = Array.from(container.querySelectorAll('.lLfZXe[role="group"], .EzyPc'));
        if (gridGroups.length > 1) {
          type = "grid_checkbox";
          columns = Array.from(container.querySelectorAll(".ssX1Bd .V4d7Ke"))
            .map((el) => cleanText(el.textContent))
            .filter(Boolean);
          gridGroups.forEach((grp) => {
            const rowChecks = Array.from(grp.querySelectorAll('[role="checkbox"]'));
            if (rowChecks.length === 0) return;
            const rowLabel =
              cleanText(grp.getAttribute("aria-label")) ||
              cleanText(grp.querySelector(".V4d7Ke")?.textContent || "");
            rows.push(rowLabel || `Linha ${rows.length + 1}`);
            gridRowElements.push(rowChecks);
          });
        } else {
          type = "checkbox";
          checkboxes.forEach((cb) => {
            const text = extractOptionText(cb);
            if (text) {
              options.push(text);
              optionElements.push(cb);
            }
          });
        }
      } else if (radioGroups.length === 1) {
        const radios = Array.from(radioGroups[0].querySelectorAll('[role="radio"]'));
        const scaleLabels = Array.from(container.querySelectorAll(".Zki2Ve, .g4s2gf"))
          .map((el) => cleanText(el.textContent))
          .filter(Boolean);

        const allNumeric =
          radios.length >= 2 &&
          radios.every((r) => /^\d+$/.test(extractOptionText(r)));

        type = allNumeric && scaleLabels.length > 0 ? "linear_scale" : "multiple_choice";
        radios.forEach((r) => {
          let text = extractOptionText(r);
          if (!text && r.getAttribute("data-value") === "__other_option__") {
            text = "Outro";
          }
          if (text) {
            options.push(text);
            optionElements.push(r);
          }
        });
        if (type === "linear_scale" && scaleLabels.length >= 2) {
          options = options.map((val, idx) => {
            if (idx === 0) return `${val} (${scaleLabels[0]})`;
            if (idx === options.length - 1) return `${val} (${scaleLabels[scaleLabels.length - 1]})`;
            return val;
          });
        }
      } else if (listbox) {
        type = "dropdown";
        listboxElement = listbox;
        const rawOpts = Array.from(listbox.querySelectorAll('[role="option"]'));
        rawOpts.forEach((opt) => {
          const val = cleanText(opt.getAttribute("data-value") || opt.textContent);
          if (!val || opt.getAttribute("data-value") === "") return;
          options.push(val);
          optionElements.push(opt);
        });
      } else if (textarea) {
        type = "paragraph";
        inputElement = textarea;
      } else if (textInput) {
        type = "short_text";
        inputElement = textInput;
      }

      if (!type) return;

      const id = `q-${extracted.length}`;
      const questionRecord = {
        id,
        type,
        title,
        description,
        options,
        rows,
        columns,
        container,
        optionElements,
        gridRowElements,
        inputElement,
        listboxElement
      };

      state.questionsById.set(id, questionRecord);
      extracted.push({
        id,
        type,
        title,
        description,
        options,
        rows,
        columns
      });
    });

    return extracted;
  }

  function removeHighlights(container) {
    const root = container || document;
    root.querySelectorAll(".ai-forms-option-highlight").forEach((el) => {
      el.classList.remove("ai-forms-option-highlight");
    });
  }

  function clearAllAnswers(silent = false) {
    document.querySelectorAll(".ai-forms-answer-box").forEach((el) => el.remove());
    removeHighlights(document);
    state.answersById.clear();
    state.autoAppliedIds.clear();
    if (!silent) {
      showToast("Respostas removidas da página.");
    }
  }

  function renderLoadingBox(question, providerLabel = "IA") {
    const existing = question.container.querySelector(".ai-forms-answer-box");
    if (existing) existing.remove();

    const box = document.createElement("div");
    box.className = "ai-forms-answer-box ai-forms-loading";
    box.dataset.questionId = question.id;
    box.innerHTML = `
      <div class="ai-forms-spinner-row">
        <span class="ai-forms-spinner"></span>
        <span>Consultando ${providerLabel}...</span>
      </div>
    `;
    question.container.appendChild(box);
  }

  function setInputNativeValue(input, value) {
    const proto =
      input.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function normalizeAnswerString(val) {
    if (val === null || val === undefined) return "";
    if (Array.isArray(val)) return val.map((v) => String(v ?? "")).filter(Boolean).join("; ");
    return String(val);
  }

  function resolveMatchedIndices(question, answerObj) {
    if (
      Array.isArray(answerObj.matched_indices) &&
      answerObj.matched_indices.length > 0
    ) {
      const valid = answerObj.matched_indices
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0 && n < question.options.length);
      if (valid.length > 0) return valid;
    }

    const ansStr = normalizeAnswerString(answerObj.answer);
    if (question.options.length > 0 && ansStr) {
      const ansLower = ansStr.toLowerCase();
      const matched = [];
      question.options.forEach((opt, idx) => {
        const optLower = String(opt || "").toLowerCase();
        if (optLower && (ansLower === optLower || ansLower.includes(optLower))) {
          matched.push(idx);
        }
      });
      if (matched.length > 0) return matched;
    }
    return [];
  }

  function isOptionChecked(el) {
    if (!el) return false;
    if (el.tagName === "INPUT" && (el.type === "radio" || el.type === "checkbox")) {
      return Boolean(el.checked);
    }
    return (
      el.getAttribute("aria-checked") === "true" ||
      el.getAttribute("aria-pressed") === "true"
    );
  }

  async function applyDropdownAnswer(question, targetText) {
    if (!targetText) return false;
    const targetLower = targetText.toLowerCase();

    // Suporte a <select> nativo (Microsoft Forms / HTML padrão)
    if (question.selectElement) {
      const sel = question.selectElement;
      const optMatch = Array.from(sel.options).find((opt) => {
        const val = cleanText(opt.textContent || opt.value).toLowerCase();
        return val === targetLower || (val && val.includes(targetLower));
      });
      if (!optMatch) return false;

      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        "value"
      )?.set;
      if (setter) {
        setter.call(sel, optMatch.value);
      } else {
        sel.value = optMatch.value;
      }
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    const listbox = question.listboxElement;
    if (!listbox) return false;

    listbox.click();
    await sleep(180);

    const popupOptions = Array.from(
      document.querySelectorAll(
        '.OA0qNb [role="option"], [role="listbox"] [role="option"], [role="option"], .ms-Dropdown-item'
      )
    ).filter((opt) => {
      const rect = opt.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const match = popupOptions.find((opt) => {
      const val = cleanText(opt.getAttribute("data-value") || opt.textContent).toLowerCase();
      return val === targetLower || (val && val.includes(targetLower));
    });

    if (match) {
      match.click();
      await sleep(120);
      return true;
    }

    document.body.click();
    return false;
  }

  async function applyAnswerToForm(question, answerObj) {
    if (question.type === "multiple_choice" || question.type === "linear_scale") {
      const indices = resolveMatchedIndices(question, answerObj);
      if (indices.length > 0) {
        const target = question.optionElements[indices[0]];
        if (target && !isOptionChecked(target)) {
          target.click();
        }
        return true;
      }
      return false;
    }

    if (question.type === "checkbox") {
      const indices = resolveMatchedIndices(question, answerObj);
      if (indices.length === 0) return false;
      const targetSet = new Set(indices);
      question.optionElements.forEach((el, idx) => {
        const checked = isOptionChecked(el);
        const shouldCheck = targetSet.has(idx);
        if (checked !== shouldCheck) {
          el.click();
        }
      });
      return true;
    }

    if (question.type === "dropdown") {
      const indices = resolveMatchedIndices(question, answerObj);
      const targetText =
        indices.length > 0
          ? question.options[indices[0]]
          : cleanText(normalizeAnswerString(answerObj.answer));
      return await applyDropdownAnswer(question, targetText);
    }

    if (question.type === "grid_radio" || question.type === "grid_checkbox") {
      const gridMap = answerObj.grid_answers || {};
      let appliedAny = false;
      Object.entries(gridMap).forEach(([rowIdxStr, colIndices]) => {
        const rowIdx = Number(rowIdxStr);
        const rowEls = question.gridRowElements[rowIdx];
        if (!rowEls || !Array.isArray(colIndices)) return;
        colIndices.forEach((colIdx) => {
          const el = rowEls[Number(colIdx)];
          if (el && !isOptionChecked(el)) {
            el.click();
            appliedAny = true;
          }
        });
      });
      return appliedAny;
    }

    if ((question.type === "short_text" || question.type === "paragraph") && question.inputElement) {
      question.inputElement.focus();
      setInputNativeValue(question.inputElement, normalizeAnswerString(answerObj.answer));
      return true;
    }

    return false;
  }

  function enqueueAutoFill(question, answerObj, box) {
    if (state.autoAppliedIds.has(question.id)) return;
    state.autoAppliedIds.add(question.id);

    state.fillQueue = state.fillQueue.then(async () => {
      const ok = await applyAnswerToForm(question, answerObj);
      if (ok && box && box.isConnected) {
        const badgeGroup = box.querySelector(".ai-forms-badge-group");
        if (badgeGroup && !badgeGroup.querySelector(".ai-forms-autofill-tag")) {
          const tag = document.createElement("span");
          tag.className = "ai-forms-autofill-tag";
          tag.textContent = "Preenchido ✓";
          badgeGroup.appendChild(tag);
        }
      }
    });
  }

  async function fillAllLoadedAnswers() {
    if (state.answersById.size === 0) {
      showToast("Nenhuma resposta carregada. Use Alt+G para obter respostas primeiro.");
      return 0;
    }

    let count = 0;
    for (const [id, answerObj] of state.answersById.entries()) {
      const question = state.questionsById.get(id);
      if (!question) continue;
      const ok = await applyAnswerToForm(question, answerObj);
      if (ok) {
        count++;
        state.autoAppliedIds.add(id);
        const box = question.container.querySelector(".ai-forms-answer-box");
        const badgeGroup = box?.querySelector(".ai-forms-badge-group");
        if (badgeGroup && !badgeGroup.querySelector(".ai-forms-autofill-tag")) {
          const tag = document.createElement("span");
          tag.className = "ai-forms-autofill-tag";
          tag.textContent = "Preenchido ✓";
          badgeGroup.appendChild(tag);
        }
      }
    }

    showToast(
      count > 0
        ? `${count} resposta(s) preenchida(s) no formulário!`
        : "Não foi possível preencher automaticamente as questões desta página.",
      count > 0 ? "success" : "error"
    );
    return count;
  }

  function normalizeConfidence(conf) {
    const raw = (conf || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (raw.includes("alta") || raw.includes("high")) return { cls: "alta", label: "Alta confiança" };
    if (raw.includes("baixa") || raw.includes("low")) return { cls: "baixa", label: "Baixa confiança" };
    if (raw.includes("media") || raw.includes("medium")) return { cls: "media", label: "Média confiança" };
    return null;
  }

  function renderAnswerBox(question, answerObj, displaySettings = {}) {
    state.answersById.set(question.id, answerObj);

    if (displaySettings.theme !== undefined || displaySettings.compactMode !== undefined) {
      applyVisualPreferences(displaySettings.theme, displaySettings.compactMode);
    }

    const existing = question.container.querySelector(".ai-forms-answer-box");
    if (existing) existing.remove();
    removeHighlights(question.container);

    const showExplanation = displaySettings.showExplanation !== false;
    const highlightOptions = displaySettings.highlightOptions !== false;
    const providerLabel = displaySettings.providerLabel || "IA";

    if (highlightOptions) {
      if (
        question.type === "multiple_choice" ||
        question.type === "checkbox" ||
        question.type === "linear_scale"
      ) {
        const indices = resolveMatchedIndices(question, answerObj);
        indices.forEach((idx) => {
          const el = question.optionElements[idx];
          if (el) {
            getOptionHighlightTarget(el).classList.add("ai-forms-option-highlight");
          }
        });
      } else if (
        (question.type === "grid_radio" || question.type === "grid_checkbox") &&
        answerObj.grid_answers
      ) {
        Object.entries(answerObj.grid_answers).forEach(([rowIdxStr, colIndices]) => {
          const rowEls = question.gridRowElements[Number(rowIdxStr)];
          if (!rowEls || !Array.isArray(colIndices)) return;
          colIndices.forEach((colIdx) => {
            const el = rowEls[Number(colIdx)];
            if (el) el.classList.add("ai-forms-option-highlight");
          });
        });
      }
    }

    const box = document.createElement("div");
    box.className = "ai-forms-answer-box";
    box.setAttribute("translate", "no");
    box.dataset.questionId = question.id;

    const header = document.createElement("div");
    header.className = "ai-forms-answer-header";

    const badgeGroup = document.createElement("div");
    badgeGroup.className = "ai-forms-badge-group";

    const badge = document.createElement("span");
    badge.className = "ai-forms-badge";
    badge.textContent = `✦ ${providerLabel}`;
    badgeGroup.appendChild(badge);

    const confInfo = normalizeConfidence(answerObj.confidence);
    if (confInfo) {
      const confEl = document.createElement("span");
      confEl.className = `ai-forms-confidence ${confInfo.cls}`;
      confEl.textContent = confInfo.label;
      badgeGroup.appendChild(confEl);
    }

    if (state.autoAppliedIds.has(question.id)) {
      const tag = document.createElement("span");
      tag.className = "ai-forms-autofill-tag";
      tag.textContent = "Preenchido ✓";
      badgeGroup.appendChild(tag);
    }

    const actions = document.createElement("div");
    actions.className = "ai-forms-actions";

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "ai-forms-btn";
    applyBtn.textContent = "Preencher";
    applyBtn.title = "Marcar ou preencher esta resposta no formulário";
    applyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ok = await applyAnswerToForm(question, answerObj);
      if (ok) {
        applyBtn.textContent = "Preenchido ✓";
        applyBtn.classList.add("applied");
        setTimeout(() => {
          applyBtn.textContent = "Preencher";
          applyBtn.classList.remove("applied");
        }, 1800);
      } else {
        showToast("Não foi possível aplicar automaticamente nesta questão.", "error");
      }
    });
    actions.appendChild(applyBtn);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ai-forms-btn";
    copyBtn.textContent = "Copiar";
    copyBtn.title = "Copiar texto da resposta";
    copyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(answerObj.answer || "");
        copyBtn.textContent = "Copiado ✓";
        copyBtn.classList.add("applied");
        setTimeout(() => {
          copyBtn.textContent = "Copiar";
          copyBtn.classList.remove("applied");
        }, 1500);
      } catch {
        showToast("Não foi possível copiar para a área de transferência.", "error");
      }
    });
    actions.appendChild(copyBtn);

    header.appendChild(badgeGroup);
    header.appendChild(actions);
    box.appendChild(header);

    const answerText = document.createElement("div");
    answerText.className = "ai-forms-answer-text";
    answerText.textContent =
      normalizeAnswerString(answerObj.answer) || "(Sem resposta retornada)";
    box.appendChild(answerText);

    const expStr = normalizeAnswerString(answerObj.explanation).trim();
    if (showExplanation && expStr) {
      const expEl = document.createElement("div");
      expEl.className = "ai-forms-explanation";
      expEl.textContent = expStr;
      box.appendChild(expEl);
    }

    question.container.appendChild(box);

    if (displaySettings.autoFill) {
      enqueueAutoFill(question, answerObj, box);
    }
  }

  function setAnswersVisible(visible, silent = false) {
    state.answersVisible = visible;
    document.documentElement.classList.toggle("ai-forms-hidden", !visible);
    if (!silent) {
      showToast(
        visible
          ? "Respostas exibidas (Alt+H para ocultar)"
          : "Respostas ocultadas (Alt+H para exibir)"
      );
    }
  }

  function toggleAnswersVisibility() {
    if (isDuplicateTrigger("TOGGLE_ANSWERS")) return;

    const hasBoxes = document.querySelectorAll(".ai-forms-answer-box").length > 0;
    if (!hasBoxes) {
      showSubtleIndicator("Alt+G", "loading", 1500);
      return;
    }
    setAnswersVisible(!state.answersVisible, true);
  }

  function renderErrorBox(question, errorMessage) {
    const existing = question.container.querySelector(".ai-forms-answer-box");
    if (existing) existing.remove();

    const box = document.createElement("div");
    box.className = "ai-forms-answer-box ai-forms-error";
    box.dataset.questionId = question.id;

    const row = document.createElement("div");
    row.className = "ai-forms-error-row";

    const msg = document.createElement("span");
    msg.textContent = `⚠ ${errorMessage}`;

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "ai-forms-btn";
    retryBtn.textContent = "Tentar novamente";
    retryBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await fetchSingleBatch([question], getFormMeta(), "IA");
    });

    row.appendChild(msg);
    row.appendChild(retryBtn);
    box.appendChild(row);
    question.container.appendChild(box);
  }

  function sendMessageWithTimeout(payload, timeoutMs = 55000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(
          new Error(
            `Tempo limite esgotado (${Math.round(timeoutMs / 1000)}s). Abra o popup e clique em "Testar modelos" para escolher um modelo rápido.`
          )
        );
      }, timeoutMs);

      chrome.runtime
        .sendMessage(payload)
        .then((res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(res);
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  function serializeQuestion(q) {
    return {
      id: q.id,
      type: q.type,
      title: q.title,
      description: q.description,
      options: q.options,
      rows: q.rows,
      columns: q.columns
    };
  }

  async function fetchSingleBatch(batchRecords, meta, providerLabel, discreet = false) {
    if (!discreet) {
      batchRecords.forEach((rec) => renderLoadingBox(rec, providerLabel));
    }
    try {
      const response = await sendMessageWithTimeout(
        {
          action: "FETCH_BATCH",
          payload: {
            formTitle: meta.formTitle,
            formDescription: meta.formDescription,
            questions: batchRecords.map(serializeQuestion)
          }
        },
        55000
      );

      if (!response || !response.ok) {
        const errMsg = response?.error || `Erro ao consultar ${providerLabel}.`;
        if (!discreet) {
          batchRecords.forEach((rec) => renderErrorBox(rec, errMsg));
        }
        return { ok: false, error: errMsg, count: 0, autoFill: false };
      }

      const answers = Array.isArray(response.answers) ? response.answers : [];
      const displaySettings = response.settings || {};
      let renderedCount = 0;

      batchRecords.forEach((rec, idx) => {
        const ans = answers.find((a) => a && a.id === rec.id) || answers[idx];
        if (ans) {
          try {
            renderAnswerBox(rec, ans, displaySettings);
            renderedCount++;
          } catch (renderErr) {
            if (!discreet) {
              renderErrorBox(rec, renderErr?.message || "Erro ao exibir resposta.");
            }
          }
        } else if (!discreet) {
          renderErrorBox(rec, "A IA não retornou resposta para esta questão.");
        }
      });

      return {
        ok: true,
        count: renderedCount,
        autoFill: Boolean(displaySettings.autoFill)
      };
    } catch (err) {
      const errMsg = err?.message || "Falha de comunicação com a extensão.";
      if (!discreet) {
        batchRecords.forEach((rec) => renderErrorBox(rec, errMsg));
      }
      return { ok: false, error: errMsg, count: 0, autoFill: false };
    }
  }

  async function handleGetAnswers() {
    if (isDuplicateTrigger("GET_ANSWERS")) return;
    if (state.isLoading) {
      return;
    }

    const questions = extractQuestions();
    if (questions.length === 0) {
      showSubtleIndicator("Sem perguntas", "error", 2500);
      return;
    }

    const storedPrefs = await settingsStorage.get([
      "provider",
      "theme",
      "compactMode",
      "autoHideCards"
    ]);
    applyVisualPreferences(storedPrefs.theme || "purple", Boolean(storedPrefs.compactMode));
    const providerLabel = storedPrefs.provider === "gemini" ? "Google Gemini" : "ChatGPT";
    const discreet = storedPrefs.autoHideCards !== false;

    state.isLoading = true;
    state.autoAppliedIds.clear();

    const allRecords = questions
      .map((q) => state.questionsById.get(q.id))
      .filter(Boolean);

    if (discreet) {
      // Modo discreto: oculta todos os cards desde o início e mostra só um indicador mínimo no canto
      setAnswersVisible(false, true);
      showSubtleIndicator(allRecords.length > 3 ? `0/${allRecords.length}` : "", "loading");
    } else {
      setAnswersVisible(true, true);
      allRecords.forEach((rec) => renderLoadingBox(rec, providerLabel));
      showToast(
        `Buscando respostas para ${allRecords.length} pergunta(s) com ${providerLabel}...`,
        "info",
        3500
      );
    }

    const BATCH_SIZE = 3;
    const meta = getFormMeta();
    let totalRendered = 0;
    let lastError = "";
    let usedAutoFill = false;

    try {
      for (let i = 0; i < allRecords.length; i += BATCH_SIZE) {
        const batchRecords = allRecords.slice(i, i + BATCH_SIZE);
        const result = await fetchSingleBatch(batchRecords, meta, providerLabel, discreet);
        totalRendered += result.count;
        if (result.autoFill) usedAutoFill = true;

        const processed = Math.min(i + BATCH_SIZE, allRecords.length);

        if (!result.ok) {
          lastError = result.error;
          if (/(401|403|404|não configurada)/i.test(result.error || "")) {
            if (!discreet) {
              const remaining = allRecords.slice(i + BATCH_SIZE);
              remaining.forEach((rec) => renderErrorBox(rec, result.error));
            }
            break;
          }
        } else if (discreet && allRecords.length > BATCH_SIZE && processed < allRecords.length) {
          showSubtleIndicator(`${processed}/${allRecords.length}`, "loading");
        } else if (!discreet && allRecords.length > BATCH_SIZE && processed < allRecords.length) {
          showToast(`Respondidas ${processed}/${allRecords.length}...`, "info", 2000);
        }
      }

      await state.fillQueue;

      if (discreet) {
        // Garante que todos os cards continuam ocultos após finalizar (Alt+H ainda permite ver se quiser)
        setAnswersVisible(false, true);
        if (totalRendered > 0) {
          showSubtleIndicator("✓", "done", 1200);
        } else {
          showSubtleIndicator(lastError || "Erro na API", "error", 3800);
        }
      } else {
        hideSubtleIndicator();
        if (totalRendered > 0) {
          showToast(
            usedAutoFill
              ? `${totalRendered} resposta(s) obtida(s) e preenchida(s)! Use Alt+H para ocultar.`
              : `${totalRendered} resposta(s) obtida(s)! Use Alt+H para ocultar/exibir.`,
            "success",
            3600
          );
        } else {
          showToast(
            lastError || `Não foi possível obter respostas com ${providerLabel}.`,
            "error",
            5500
          );
        }
      }
    } finally {
      state.isLoading = false;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.action) return;

    if (message.action === "GET_ANSWERS") {
      handleGetAnswers();
      sendResponse({ ok: true });
      return;
    }

    if (message.action === "TOGGLE_ANSWERS") {
      toggleAnswersVisibility();
      sendResponse({ ok: true, answersVisible: state.answersVisible });
      return;
    }

    if (message.action === "FILL_ALL_ANSWERS") {
      fillAllLoadedAnswers().then((count) => {
        sendResponse({ ok: true, count });
      });
      return true;
    }

    if (message.action === "CLEAR_ANSWERS") {
      clearAllAnswers();
      sendResponse({ ok: true });
      return;
    }

    if (message.action === "PARTIAL_ANSWERS") {
      const answers = message.answers || [];
      const displaySettings = message.settings || {};
      answers.forEach((ans) => {
        const rec = state.questionsById.get(ans.id);
        if (rec) {
          renderAnswerBox(rec, ans, displaySettings);
        }
      });
      if (message.progress && message.progress.totalBatches > 1) {
        showToast(
          `Processando respostas: ${message.progress.done}/${message.progress.total}...`,
          "info",
          2000
        );
      }
      return;
    }

    if (message.action === "GET_STATUS") {
      const questionCount = state.isLoading
        ? state.questionsById.size
        : extractQuestions().length;
      sendResponse({
        isGoogleForm: true,
        questionCount,
        answeredCount: state.answersById.size,
        answersVisible: state.answersVisible,
        isLoading: state.isLoading
      });
    }
  });

  window.addEventListener(
    "keydown",
    (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const key = (e.key || "").toLowerCase();
      if (key === "g") {
        e.preventDefault();
        handleGetAnswers();
      } else if (key === "h") {
        e.preventDefault();
        toggleAnswersVisibility();
      }
    },
    true
  );
})();
