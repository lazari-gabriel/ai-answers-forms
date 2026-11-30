const DEFAULT_SETTINGS = {
  provider: "openai",
  apiKey: "",
  openaiApiKey: "",
  geminiApiKey: "",
  openaiModel: "gpt-4o-mini",
  geminiModel: "gemini-3.8-flash",
  customModel: "",
  apiUrl: "https://api.openai.com/v1/chat/completions",
  showExplanation: true,
  highlightOptions: true,
  autoFill: false,
  autoHideCards: true,
  responseLanguage: "same",
  theme: "purple",
  compactMode: false
};

const EXCLUDED_GEMINI_MODEL_RE =
  /(tts|live|audio|image|imagen|veo|embedding|robotics|transcribe|computer-use|deep-research|aqa|bison|gecko)/i;

const els = {
  pageStatusBadge: document.getElementById("pageStatusBadge"),
  pageInfo: document.getElementById("pageInfo"),
  btnGetAnswers: document.getElementById("btnGetAnswers"),
  btnToggleAnswers: document.getElementById("btnToggleAnswers"),
  toggleLabel: document.getElementById("toggleLabel"),
  btnFillAll: document.getElementById("btnFillAll"),
  btnClearAnswers: document.getElementById("btnClearAnswers"),
  providerTabs: Array.from(document.querySelectorAll(".provider-tab")),
  openaiKeyWrap: document.getElementById("openaiKeyWrap"),
  geminiKeyWrap: document.getElementById("geminiKeyWrap"),
  openaiApiKey: document.getElementById("openaiApiKey"),
  geminiApiKey: document.getElementById("geminiApiKey"),
  openaiModelWrap: document.getElementById("openaiModelWrap"),
  geminiModelWrap: document.getElementById("geminiModelWrap"),
  openaiModel: document.getElementById("openaiModel"),
  geminiModel: document.getElementById("geminiModel"),
  btnRefreshGeminiModels: document.getElementById("btnRefreshGeminiModels"),
  btnAutoFindModel: document.getElementById("btnAutoFindModel"),
  customModelWrap: document.getElementById("customModelWrap"),
  customModel: document.getElementById("customModel"),
  openaiAdvancedWrap: document.getElementById("openaiAdvancedWrap"),
  responseLanguage: document.getElementById("responseLanguage"),
  apiUrl: document.getElementById("apiUrl"),
  autoFill: document.getElementById("autoFill"),
  autoHideCards: document.getElementById("autoHideCards"),
  showExplanation: document.getElementById("showExplanation"),
  highlightOptions: document.getElementById("highlightOptions"),
  compactMode: document.getElementById("compactMode"),
  themeChips: Array.from(document.querySelectorAll(".theme-chip")),
  btnTestApi: document.getElementById("btnTestApi"),
  btnSave: document.getElementById("btnSave"),
  feedback: document.getElementById("feedback")
};

let activeFormTabId = null;
let selectedProvider = "openai";
let selectedTheme = "purple";

function showFeedback(text, isError = false) {
  els.feedback.textContent = text;
  els.feedback.classList.remove("hidden", "ok", "err");
  els.feedback.classList.add(isError ? "err" : "ok");
  els.feedback.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(
        `Tempo limite esgotado (${Math.round(timeoutMs / 1000)}s). Verifique sua internet ou clique em "↻ Atualizar" para testar outro modelo.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function updateProviderUI(provider) {
  selectedProvider = provider === "gemini" ? "gemini" : "openai";
  const isGemini = selectedProvider === "gemini";

  els.providerTabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.provider === selectedProvider);
  });

  els.openaiKeyWrap.classList.toggle("hidden", isGemini);
  els.openaiModelWrap.classList.toggle("hidden", isGemini);
  els.openaiAdvancedWrap.classList.toggle("hidden", isGemini);

  els.geminiKeyWrap.classList.toggle("hidden", !isGemini);
  els.geminiModelWrap.classList.toggle("hidden", !isGemini);
  els.btnAutoFindModel.classList.toggle("hidden", !isGemini);

  updateCustomModelVisibility();
}

function updateCustomModelVisibility() {
  const activeSelect =
    selectedProvider === "gemini" ? els.geminiModel : els.openaiModel;
  els.customModelWrap.classList.toggle("hidden", activeSelect.value !== "custom");
}

function updateThemeUI(theme) {
  selectedTheme = theme || "purple";
  els.themeChips.forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.theme === selectedTheme);
  });
}

const settingsStorage = chrome.storage.sync || chrome.storage.local;

async function loadSettings() {
  const keys = Object.keys(DEFAULT_SETTINGS);
  let stored = await settingsStorage.get(keys);

  // Migração automática de chrome.storage.local para chrome.storage.sync
  if (
    chrome.storage.sync &&
    Object.keys(stored).length === 0 &&
    chrome.storage.local
  ) {
    const localStored = await chrome.storage.local.get(keys);
    if (Object.keys(localStored).length > 0) {
      stored = localStored;
      await chrome.storage.sync.set(localStored).catch(() => {});
    }
  }

  const settings = { ...DEFAULT_SETTINGS, ...stored };

  const openaiKey = settings.openaiApiKey || settings.apiKey || "";
  els.openaiApiKey.value = openaiKey;
  els.geminiApiKey.value = settings.geminiApiKey || "";
  els.openaiModel.value = settings.openaiModel || "gpt-4o-mini";

  const savedGeminiModel = settings.geminiModel || "gemini-3.8-flash";
  const hasGeminiOption = Array.from(els.geminiModel.options).some(
    (opt) => opt.value === savedGeminiModel
  );
  if (hasGeminiOption) {
    els.geminiModel.value = savedGeminiModel;
  } else if (savedGeminiModel === "gemini-2.5-flash" || savedGeminiModel === "gemini-2.0-flash") {
    els.geminiModel.value = "gemini-3.8-flash";
    await settingsStorage.set({ geminiModel: "gemini-3.8-flash" });
  } else {
    const opt = document.createElement("option");
    opt.value = savedGeminiModel;
    opt.textContent = savedGeminiModel;
    els.geminiModel.insertBefore(opt, els.geminiModel.lastElementChild);
    els.geminiModel.value = savedGeminiModel;
  }

  els.customModel.value = settings.customModel || "";
  els.responseLanguage.value = settings.responseLanguage || "same";
  els.apiUrl.value = settings.apiUrl || DEFAULT_SETTINGS.apiUrl;
  els.autoFill.checked = Boolean(settings.autoFill);
  els.autoHideCards.checked = settings.autoHideCards !== false;
  els.showExplanation.checked = settings.showExplanation !== false;
  els.highlightOptions.checked = settings.highlightOptions !== false;
  els.compactMode.checked = Boolean(settings.compactMode);

  updateProviderUI(settings.provider || "openai");
  updateThemeUI(settings.theme || "purple");
}

function collectSettingsFromUI() {
  return {
    provider: selectedProvider,
    apiKey: els.openaiApiKey.value.trim(),
    openaiApiKey: els.openaiApiKey.value.trim(),
    geminiApiKey: els.geminiApiKey.value.trim(),
    openaiModel: els.openaiModel.value,
    geminiModel: els.geminiModel.value,
    customModel: els.customModel.value.trim(),
    responseLanguage: els.responseLanguage.value,
    apiUrl: els.apiUrl.value.trim() || DEFAULT_SETTINGS.apiUrl,
    autoFill: els.autoFill.checked,
    autoHideCards: els.autoHideCards.checked,
    showExplanation: els.showExplanation.checked,
    highlightOptions: els.highlightOptions.checked,
    theme: selectedTheme,
    compactMode: els.compactMode.checked
  };
}

async function ensureOriginPermissionIfNeeded(apiUrl) {
  try {
    const parsed = new URL(apiUrl);
    if (parsed.hostname === "api.openai.com") return true;
    const originPattern = `${parsed.origin}/*`;
    const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
    if (hasPerm) return true;
    return await chrome.permissions.request({ origins: [originPattern] });
  } catch {
    return false;
  }
}

async function saveSettings(silent = false) {
  const settings = collectSettingsFromUI();

  if (
    settings.provider === "openai" &&
    settings.apiUrl &&
    settings.apiUrl !== DEFAULT_SETTINGS.apiUrl
  ) {
    try {
      new URL(settings.apiUrl);
    } catch {
      showFeedback("URL do endpoint inválida.", true);
      return false;
    }
    const granted = await ensureOriginPermissionIfNeeded(settings.apiUrl);
    if (!granted) {
      showFeedback("Permissão negada para o endpoint personalizado.", true);
      return false;
    }
  }

  await settingsStorage.set(settings);
  if (!silent) {
    showFeedback("Configurações salvas e sincronizadas na sua conta Google!");
  }
  return true;
}

function setFormActionsEnabled(enabled) {
  els.btnGetAnswers.disabled = !enabled;
  els.btnToggleAnswers.disabled = !enabled;
  els.btnFillAll.disabled = !enabled;
  els.btnClearAnswers.disabled = !enabled;
}

function getFormPlatformName(url) {
  if (!url) return null;
  if (url.startsWith("https://docs.google.com/forms/")) return "Google Forms";
  if (
    url.startsWith("https://forms.office.com/") ||
    url.startsWith("https://forms.microsoft.com/") ||
    url.startsWith("https://forms.cloud.microsoft/")
  ) {
    return "Microsoft Forms";
  }
  return null;
}

async function refreshTabStatus() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const platformName = getFormPlatformName(tab?.url);
  const isForm = Boolean(tab && tab.id && platformName);

  if (!isForm) {
    activeFormTabId = null;
    els.pageStatusBadge.textContent = "Fora do Forms";
    els.pageStatusBadge.className = "status-pill neutral";
    els.pageInfo.textContent =
      "Abra um questionário do Google Forms ou Microsoft Forms para obter respostas.";
    setFormActionsEnabled(false);
    return;
  }

  activeFormTabId = tab.id;
  try {
    const status = await chrome.tabs.sendMessage(tab.id, { action: "GET_STATUS" });
    els.pageStatusBadge.textContent = `${platformName} ativo`;
    els.pageStatusBadge.className = "status-pill active";
    setFormActionsEnabled(true);

    if (status?.isLoading) {
      els.pageInfo.textContent = "Buscando respostas com a IA...";
    } else if (status?.answeredCount > 0) {
      els.pageInfo.textContent = `${status.answeredCount} de ${status.questionCount} pergunta(s) respondida(s). Respostas ${
        status.answersVisible ? "visíveis" : "ocultas"
      }.`;
      els.toggleLabel.textContent = status.answersVisible
        ? "Ocultar"
        : "Mostrar";
    } else {
      els.pageInfo.textContent = `${status?.questionCount ?? 0} pergunta(s) detectada(s) nesta página.`;
      els.toggleLabel.textContent = "Mostrar / Ocultar";
    }
  } catch {
    els.pageStatusBadge.textContent = "Recarregue a aba";
    els.pageStatusBadge.className = "status-pill neutral";
    els.pageInfo.textContent =
      `Recarregue a página do ${platformName} (F5) após instalar ou atualizar a extensão.`;
    setFormActionsEnabled(false);
  }
}

els.providerTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    updateProviderUI(tab.dataset.provider);
  });
});

document.querySelectorAll(".toggle-key-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetInput = document.getElementById(btn.dataset.target);
    if (!targetInput) return;
    targetInput.type = targetInput.type === "password" ? "text" : "password";
  });
});

els.openaiModel.addEventListener("change", updateCustomModelVisibility);
els.geminiModel.addEventListener("change", updateCustomModelVisibility);

els.btnRefreshGeminiModels.addEventListener("click", async () => {
  const geminiApiKey = els.geminiApiKey.value.trim();
  if (!geminiApiKey) {
    showFeedback("Cole sua chave do Google Gemini antes de atualizar a lista.", true);
    return;
  }

  els.btnRefreshGeminiModels.disabled = true;
  els.btnRefreshGeminiModels.textContent = "Carregando...";
  try {
    const res = await fetchWithTimeout(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
      {
        method: "GET",
        headers: { "x-goog-api-key": geminiApiKey }
      },
      15000
    );
    if (!res.ok) {
      let msg = "";
      try {
        const j = await res.json();
        msg = j?.error?.message || "";
      } catch {}
      showFeedback(`Erro ao listar modelos (${res.status}): ${msg || res.statusText}`, true);
      return;
    }

    const data = await res.json();
    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          typeof m.name === "string" &&
          m.name.includes("gemini") &&
          !EXCLUDED_GEMINI_MODEL_RE.test(m.name)
      )
      .map((m) => ({
        id: m.name.replace(/^models\//, ""),
        displayName: m.displayName || m.name.replace(/^models\//, "")
      }));

    if (models.length === 0) {
      showFeedback("Nenhum modelo Gemini encontrado para esta chave.", true);
      return;
    }

    const prevValue = els.geminiModel.value;
    els.geminiModel.innerHTML = "";
    models.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.id;
      els.geminiModel.appendChild(opt);
    });
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "Outro modelo...";
    els.geminiModel.appendChild(customOpt);

    if (models.some((m) => m.id === prevValue)) {
      els.geminiModel.value = prevValue;
    } else {
      const preferred =
        models.find((m) => m.id.includes("3.8-flash")) ||
        models.find((m) => m.id.includes("flash")) ||
        models[0];
      if (preferred) els.geminiModel.value = preferred.id;
    }
    updateCustomModelVisibility();
    await saveSettings(true);
    showFeedback(`${models.length} modelos Gemini carregados! Clique em Testar API.`);
  } catch (err) {
    showFeedback(err?.message || "Erro ao buscar modelos Gemini.", true);
  } finally {
    els.btnRefreshGeminiModels.disabled = false;
    els.btnRefreshGeminiModels.textContent = "↻ Atualizar";
  }
});

async function probeGeminiModelJson(apiKey, modelId) {
  const startedAt = performance.now();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId
  )}:generateContent`;

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: 'Responda apenas JSON: {"answers":[{"id":"q-0","answer":"4","matched_indices":[1]}]} para a pergunta: Quanto é 2+2? Opções: ["3","4"]'
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 256,
      responseMimeType: "application/json"
    }
  };

  if (/gemini-[3-9]/i.test(modelId)) {
    body.generationConfig.thinkingConfig = {
      thinkingLevel: "LOW",
      includeThoughts: false
    };
  } else if (/gemini-2\.5/i.test(modelId)) {
    body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  try {
    let res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(body)
      },
      12000
    );

    if (res.status === 400 && body.generationConfig.thinkingConfig) {
      delete body.generationConfig.thinkingConfig;
      res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify(body)
        },
        12000
      );
    }

    const elapsedMs = performance.now() - startedAt;
    if (!res.ok) {
      return { modelId, ok: false, status: res.status, elapsedMs, reason: `HTTP ${res.status}` };
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();

    if (!text) {
      return { modelId, ok: false, elapsedMs, reason: "Resposta vazia" };
    }

    JSON.parse(text);
    return { modelId, ok: true, elapsedMs };
  } catch (err) {
    const elapsedMs = performance.now() - startedAt;
    const isTimeout = /Tempo limite/i.test(err?.message || "");
    return {
      modelId,
      ok: false,
      elapsedMs,
      reason: isTimeout ? "Lento (>12s)" : err?.message || "Erro"
    };
  }
}

els.btnAutoFindModel.addEventListener("click", async () => {
  const geminiApiKey = els.geminiApiKey.value.trim();
  if (!geminiApiKey) {
    showFeedback("Cole sua chave do Google Gemini primeiro.", true);
    return;
  }

  els.btnAutoFindModel.disabled = true;
  els.btnAutoFindModel.textContent = "Testando modelos...";
  showFeedback("Buscando lista de modelos Gemini disponíveis...");

  try {
    const res = await fetchWithTimeout(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
      {
        method: "GET",
        headers: { "x-goog-api-key": geminiApiKey }
      },
      12000
    );

    if (!res.ok) {
      let msg = "";
      try {
        const j = await res.json();
        msg = j?.error?.message || "";
      } catch {}
      showFeedback(`Erro ao listar modelos (${res.status}): ${msg || res.statusText}`, true);
      return;
    }

    const data = await res.json();
    const available = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          typeof m.name === "string" &&
          m.name.includes("gemini") &&
          !EXCLUDED_GEMINI_MODEL_RE.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ""));

    if (available.length === 0) {
      showFeedback("Nenhum modelo Gemini de texto encontrado para esta chave.", true);
      return;
    }

    // Prioriza modelos mais rápidos (flash-lite, flash) para testar primeiro
    const scoreModel = (id) => {
      const s = id.toLowerCase();
      if (s.includes("flash-lite")) return 1;
      if (s.includes("3.8-flash")) return 2;
      if (s.includes("flash")) return 3;
      if (s.includes("pro")) return 5;
      return 4;
    };

    const candidates = [...available].sort((a, b) => scoreModel(a) - scoreModel(b)).slice(0, 6);
    showFeedback(`Testando ${candidates.length} modelos com JSON real (até 12s)...`);

    const results = await Promise.all(
      candidates.map((modelId) => probeGeminiModelJson(geminiApiKey, modelId))
    );

    const working = results
      .filter((r) => r.ok)
      .sort((a, b) => a.elapsedMs - b.elapsedMs);

    // Atualiza o dropdown com os modelos disponíveis
    els.geminiModel.innerHTML = "";
    available.forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      els.geminiModel.appendChild(opt);
    });
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "Outro modelo...";
    els.geminiModel.appendChild(customOpt);

    const lines = results.map((r) =>
      r.ok
        ? `✓ ${r.modelId} — ${(r.elapsedMs / 1000).toFixed(1)}s`
        : `✗ ${r.modelId} — ${r.reason}`
    );

    if (working.length > 0) {
      const best = working[0];
      els.geminiModel.value = best.modelId;
      updateCustomModelVisibility();
      await saveSettings(true);
      showFeedback(
        `Selecionado o mais rápido: ${best.modelId} (${(best.elapsedMs / 1000).toFixed(1)}s)!\n${lines.join(
          "\n"
        )}`,
        false
      );
    } else {
      showFeedback(
        `Nenhum dos ${candidates.length} modelos respondeu a tempo:\n${lines.join("\n")}`,
        true
      );
    }
  } catch (err) {
    showFeedback(err?.message || "Erro ao testar modelos.", true);
  } finally {
    els.btnAutoFindModel.disabled = false;
    els.btnAutoFindModel.textContent = "⚡ Testar modelos e escolher o mais rápido";
  }
});

// Atualiza tema e modo compacto imediatamente na página ao clicar
els.themeChips.forEach((chip) => {
  chip.addEventListener("click", async () => {
    updateThemeUI(chip.dataset.theme);
    await settingsStorage.set({ theme: selectedTheme });
  });
});

els.compactMode.addEventListener("change", async () => {
  await settingsStorage.set({ compactMode: els.compactMode.checked });
});

els.btnSave.addEventListener("click", async () => {
  await saveSettings(false);
});

els.btnTestApi.addEventListener("click", async () => {
  const settings = collectSettingsFromUI();
  const isGemini = settings.provider === "gemini";
  const activeKey = isGemini ? settings.geminiApiKey : settings.openaiApiKey;
  const activeModel = isGemini
    ? settings.geminiModel === "custom" && settings.customModel
      ? settings.customModel
      : settings.geminiModel || "gemini-3.8-flash"
    : settings.openaiModel === "custom" && settings.customModel
      ? settings.customModel
      : settings.openaiModel || "gpt-4o-mini";

  if (!activeKey) {
    showFeedback(
      `Informe sua chave da API (${isGemini ? "Google Gemini" : "OpenAI"}) antes de testar.`,
      true
    );
    return;
  }

  if (
    !isGemini &&
    settings.apiUrl &&
    settings.apiUrl !== DEFAULT_SETTINGS.apiUrl
  ) {
    const granted = await ensureOriginPermissionIfNeeded(settings.apiUrl);
    if (!granted) {
      showFeedback("Permissão negada para acessar o endpoint informado.", true);
      return;
    }
  }

  els.btnTestApi.disabled = true;
  els.btnTestApi.textContent = "Testando...";
  showFeedback(`Testando ${isGemini ? "Google Gemini" : "ChatGPT"} (${activeModel})...`, false);

  try {
    if (isGemini) {
      const startedAt = performance.now();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        activeModel
      )}:generateContent`;
      const body = {
        contents: [{ role: "user", parts: [{ text: "Responda apenas: OK" }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 64
        }
      };
      if (/gemini-[3-9]/i.test(activeModel)) {
        body.generationConfig.thinkingConfig = {
          thinkingLevel: "LOW",
          includeThoughts: false
        };
      } else if (/gemini-2\.5/i.test(activeModel)) {
        body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      let res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": activeKey
          },
          body: JSON.stringify(body)
        },
        20000
      );

      if (res.status === 400 && body.generationConfig.thinkingConfig) {
        delete body.generationConfig.thinkingConfig;
        res = await fetchWithTimeout(
          endpoint,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": activeKey
            },
            body: JSON.stringify(body)
          },
          20000
        );
      }

      if (!res.ok) {
        let msg = "";
        try {
          const j = await res.json();
          msg = j?.error?.message || "";
        } catch {}
        const hint =
          res.status === 404
            ? ' Clique em "↻ Atualizar" ao lado de Modelo Gemini para ver os modelos disponíveis.'
            : "";
        showFeedback(`Falha Gemini (${res.status}): ${msg || res.statusText}${hint}`, true);
        return;
      }

      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      await saveSettings(true);
      showFeedback(
        `Conexão OK com Google Gemini (${activeModel}) em ${elapsed}s! Configurações salvas.`
      );
      return;
    }

    const res = await fetchWithTimeout(
      settings.apiUrl || DEFAULT_SETTINGS.apiUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeKey}`
        },
        body: JSON.stringify({
          model: activeModel,
          max_tokens: 16,
          messages: [{ role: "user", content: "Responda apenas: OK" }]
        })
      },
      15000
    );

    if (!res.ok) {
      let msg = "";
      try {
        const j = await res.json();
        msg = j?.error?.message || "";
      } catch {}
      showFeedback(`Falha OpenAI (${res.status}): ${msg || res.statusText}`, true);
      return;
    }

    await saveSettings(true);
    showFeedback(`Conexão OK com ChatGPT (${activeModel})! Configurações salvas.`);
  } catch (err) {
    showFeedback(err?.message || "Erro de rede ao testar a API.", true);
  } finally {
    els.btnTestApi.disabled = false;
    els.btnTestApi.textContent = "Testar API";
  }
});

els.btnGetAnswers.addEventListener("click", async () => {
  if (!activeFormTabId) return;
  const saved = await saveSettings(true);
  if (!saved) return;

  const settings = collectSettingsFromUI();
  const activeKey =
    settings.provider === "gemini" ? settings.geminiApiKey : settings.openaiApiKey;

  if (!activeKey) {
    showFeedback(
      `Insira sua chave da API (${
        settings.provider === "gemini" ? "Google Gemini" : "OpenAI"
      }) primeiro.`,
      true
    );
    return;
  }

  await chrome.tabs.sendMessage(activeFormTabId, {
    action: "GET_ANSWERS",
    source: "popup"
  });
  window.close();
});

els.btnToggleAnswers.addEventListener("click", async () => {
  if (!activeFormTabId) return;
  const res = await chrome.tabs.sendMessage(activeFormTabId, {
    action: "TOGGLE_ANSWERS",
    source: "popup"
  });
  if (typeof res?.answersVisible === "boolean") {
    els.toggleLabel.textContent = res.answersVisible ? "Ocultar" : "Mostrar";
  }
  await refreshTabStatus();
});

els.btnFillAll.addEventListener("click", async () => {
  if (!activeFormTabId) return;
  await chrome.tabs.sendMessage(activeFormTabId, {
    action: "FILL_ALL_ANSWERS",
    source: "popup"
  });
  window.close();
});

els.btnClearAnswers.addEventListener("click", async () => {
  if (!activeFormTabId) return;
  await chrome.tabs.sendMessage(activeFormTabId, {
    action: "CLEAR_ANSWERS",
    source: "popup"
  });
  await refreshTabStatus();
});

document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  await refreshTabStatus();
});
