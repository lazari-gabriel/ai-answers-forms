const DEFAULT_SETTINGS = {
  provider: "openai", // "openai" | "gemini"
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

const FORM_URL_PATTERNS = [
  "https://docs.google.com/forms/*",
  "https://forms.office.com/*",
  "https://forms.microsoft.com/*",
  "https://forms.cloud.microsoft/*"
];

function isSupportedFormUrl(url) {
  if (!url) return false;
  return (
    url.startsWith("https://docs.google.com/forms/") ||
    url.startsWith("https://forms.office.com/") ||
    url.startsWith("https://forms.microsoft.com/") ||
    url.startsWith("https://forms.cloud.microsoft/")
  );
}
const EXCLUDED_GEMINI_MODEL_RE =
  /(tts|live|audio|image|imagen|veo|embedding|robotics|transcribe|computer-use|deep-research|aqa|bison|gecko)/i;

async function fetchWithTimeout(url, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(
        `Tempo limite esgotado (${Math.round(timeoutMs / 1000)}s) aguardando resposta da API.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "ai-forms-root",
      title: "Formulários de Respostas com IA",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: "ai-forms-get-answers",
      parentId: "ai-forms-root",
      title: "Obter respostas (Alt+G)",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: "ai-forms-toggle-answers",
      parentId: "ai-forms-root",
      title: "Mostrar/Ocultar respostas (Alt+H)",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: "ai-forms-fill-all",
      parentId: "ai-forms-root",
      title: "Preencher todas as respostas",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: "ai-forms-sep",
      parentId: "ai-forms-root",
      type: "separator",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });

    chrome.contextMenus.create({
      id: "ai-forms-clear-answers",
      parentId: "ai-forms-root",
      title: "Limpar respostas",
      contexts: ["page", "selection", "editable"],
      documentUrlPatterns: FORM_URL_PATTERNS
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  createContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  createContextMenus();
});

function sendTabAction(tabId, action, source) {
  if (!tabId) return;
  chrome.tabs.sendMessage(tabId, { action, source }).catch(() => {});
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;

  if (info.menuItemId === "ai-forms-get-answers") {
    sendTabAction(tab.id, "GET_ANSWERS", "contextMenu");
  } else if (info.menuItemId === "ai-forms-toggle-answers") {
    sendTabAction(tab.id, "TOGGLE_ANSWERS", "contextMenu");
  } else if (info.menuItemId === "ai-forms-fill-all") {
    sendTabAction(tab.id, "FILL_ALL_ANSWERS", "contextMenu");
  } else if (info.menuItemId === "ai-forms-clear-answers") {
    sendTabAction(tab.id, "CLEAR_ANSWERS", "contextMenu");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !isSupportedFormUrl(tab.url)) {
    return;
  }

  if (command === "get-answers") {
    sendTabAction(tab.id, "GET_ANSWERS", "command");
  } else if (command === "toggle-answers") {
    sendTabAction(tab.id, "TOGGLE_ANSWERS", "command");
  }
});

async function getSettings() {
  const keys = Object.keys(DEFAULT_SETTINGS);
  const syncStorage = chrome.storage.sync || chrome.storage.local;
  const storedSync = await syncStorage.get(keys);

  // Migração automática de versões antigas que salvavam apenas em storage.local
  if (
    chrome.storage.sync &&
    Object.keys(storedSync).length === 0 &&
    chrome.storage.local
  ) {
    const storedLocal = await chrome.storage.local.get(keys);
    if (Object.keys(storedLocal).length > 0) {
      await chrome.storage.sync.set(storedLocal).catch(() => {});
      const migrated = { ...DEFAULT_SETTINGS, ...storedLocal };
      if (!migrated.openaiApiKey && migrated.apiKey) {
        migrated.openaiApiKey = migrated.apiKey;
      }
      return migrated;
    }
  }

  const merged = { ...DEFAULT_SETTINGS, ...storedSync };
  if (!merged.openaiApiKey && merged.apiKey) {
    merged.openaiApiKey = merged.apiKey;
  }
  return merged;
}

function getActiveProviderConfig(settings) {
  const provider = settings.provider === "gemini" ? "gemini" : "openai";
  if (provider === "gemini") {
    const model =
      settings.geminiModel === "custom" && settings.customModel?.trim()
        ? settings.customModel.trim()
        : settings.geminiModel || "gemini-3.8-flash";
    return {
      provider: "gemini",
      providerLabel: "Google Gemini",
      apiKey: (settings.geminiApiKey || "").trim(),
      model
    };
  }

  const model =
    settings.openaiModel === "custom" && settings.customModel?.trim()
      ? settings.customModel.trim()
      : settings.openaiModel || "gpt-4o-mini";
  return {
    provider: "openai",
    providerLabel: "ChatGPT",
    apiKey: (settings.openaiApiKey || settings.apiKey || "").trim(),
    model,
    apiUrl: (settings.apiUrl || DEFAULT_SETTINGS.apiUrl).trim()
  };
}

function buildSystemPrompt(settings) {
  const languageRule =
    settings.responseLanguage === "pt-BR"
      ? "Responda sempre em português do Brasil, exceto quando precisar repetir literalmente uma opção em outro idioma."
      : "Responda no mesmo idioma de cada pergunta.";

  const explanationRule = settings.showExplanation
    ? "Inclua uma explicação curta (1 frase) em 'explanation'."
    : "Deixe 'explanation' como string vazia \"\".";

  return [
    "Você responde questionários (Google Forms e Microsoft Forms) com precisão e rapidez.",
    languageRule,
    explanationRule,
    "Para cada item de 'perguntas', devolva um objeto em 'answers' preservando EXATAMENTE o mesmo 'id':",
    "- multiple_choice / dropdown / linear_scale: texto exato da opção correta em 'answer' e índice 0-based em 'matched_indices' (ex: [1]).",
    "- checkbox: opções corretas separadas por '; ' em 'answer' e índices em 'matched_indices' (ex: [0, 2]).",
    "- grid_radio / grid_checkbox: resumo em 'answer' e mapa linha->colunas em 'grid_answers'.",
    "- short_text / paragraph: resposta direta em 'answer' e 'matched_indices': [].",
    'Responda SOMENTE JSON válido: {"answers":[{"id":"q-0","answer":"...","matched_indices":[0],"grid_answers":{},"explanation":"...","confidence":"alta"}]}'
  ].join("\n");
}

function parseJsonResponse(rawContent) {
  const trimmed = (rawContent || "").trim();
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      parsed = JSON.parse(fenced[1].trim());
    } else {
      const firstObj = trimmed.indexOf("{");
      const lastObj = trimmed.lastIndexOf("}");
      const firstArr = trimmed.indexOf("[");
      const lastArr = trimmed.lastIndexOf("]");
      if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
        parsed = JSON.parse(trimmed.slice(firstObj, lastObj + 1));
      } else if (firstArr !== -1 && lastArr > firstArr) {
        parsed = JSON.parse(trimmed.slice(firstArr, lastArr + 1));
      } else {
        throw new Error("A resposta da IA não veio em formato JSON válido.");
      }
    }
  }

  if (Array.isArray(parsed)) {
    return { answers: parsed };
  }
  if (parsed && Array.isArray(parsed.answers)) {
    return parsed;
  }
  if (parsed && Array.isArray(parsed.respostas)) {
    return { answers: parsed.respostas };
  }
  if (parsed && typeof parsed === "object" && (parsed.answer !== undefined || parsed.id !== undefined)) {
    return { answers: [parsed] };
  }
  throw new Error("Formato inesperado na resposta da IA (campo 'answers' ausente).");
}

function normalizeAnswerText(val) {
  if (val === null || val === undefined) return "";
  if (Array.isArray(val)) return val.map((v) => String(v ?? "")).filter(Boolean).join("; ");
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function normalizeBatchAnswers(rawAnswers, batchQuestions) {
  const validIds = new Set(batchQuestions.map((q) => q.id));
  const usedIds = new Set();

  return rawAnswers.map((item, idx) => {
    const obj = item && typeof item === "object" ? item : {};
    let resolvedId = typeof obj.id === "string" ? obj.id.trim() : "";

    if (!validIds.has(resolvedId) || usedIds.has(resolvedId)) {
      const fallbackQ = batchQuestions[idx];
      if (fallbackQ && !usedIds.has(fallbackQ.id)) {
        resolvedId = fallbackQ.id;
      } else {
        const nextUnused = batchQuestions.find((q) => !usedIds.has(q.id));
        resolvedId = nextUnused ? nextUnused.id : resolvedId || `q-${idx}`;
      }
    }
    usedIds.add(resolvedId);

    const matchedIndices = Array.isArray(obj.matched_indices)
      ? obj.matched_indices.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0)
      : [];

    return {
      id: resolvedId,
      answer: normalizeAnswerText(obj.answer ?? obj.resposta ?? ""),
      matched_indices: matchedIndices,
      grid_answers:
        obj.grid_answers && typeof obj.grid_answers === "object" && !Array.isArray(obj.grid_answers)
          ? obj.grid_answers
          : {},
      explanation: normalizeAnswerText(obj.explanation ?? obj.explicacao ?? ""),
      confidence: normalizeAnswerText(obj.confidence ?? obj.confianca ?? "")
    };
  });
}

function buildUserPayload(formMeta, batchQuestions) {
  return {
    formulario: {
      titulo: formMeta.formTitle || "",
      descricao: formMeta.formDescription || ""
    },
    perguntas: batchQuestions.map((q) => {
      const item = {
        id: q.id,
        tipo: q.type,
        enunciado: q.title
      };
      if (q.description) item.descricao = q.description;
      if (q.options && q.options.length > 0) item.options = q.options;
      if (q.rows && q.rows.length > 0) item.rows = q.rows;
      if (q.columns && q.columns.length > 0) item.columns = q.columns;
      return item;
    })
  };
}

async function queryOpenAIBatch(config, systemPrompt, userPromptText) {
  const response = await fetchWithTimeout(
    config.apiUrl,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPromptText }
        ]
      })
    },
    45000
  );

  if (!response.ok) {
    let apiErrorMsg = "";
    try {
      const errJson = await response.json();
      apiErrorMsg = errJson?.error?.message || "";
    } catch {}

    if (response.status === 401) {
      throw new Error(
        "Chave da API OpenAI inválida ou expirada (401). Verifique nas configurações."
      );
    }
    if (response.status === 429) {
      throw new Error(
        "Limite de requisições ou créditos da OpenAI atingido (429). Verifique seu saldo."
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Modelo "${config.model}" ou endpoint não encontrado (404). ${apiErrorMsg}`
      );
    }
    throw new Error(
      `Erro na API OpenAI (${response.status}): ${apiErrorMsg || response.statusText}`
    );
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("A API da OpenAI retornou uma resposta vazia.");
  }
  return content;
}

function getGeminiThinkingConfig(modelName) {
  const m = (modelName || "").toLowerCase();
  if (m.includes("gemini-2.5")) {
    return { thinkingBudget: 0, includeThoughts: false };
  }
  if (/gemini-[3-9]/.test(m)) {
    return { thinkingLevel: "LOW", includeThoughts: false };
  }
  return null;
}

async function callGeminiGenerateContent(endpoint, apiKey, bodyObj, timeoutMs) {
  let lastResponse = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    lastResponse = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(bodyObj)
      },
      timeoutMs
    );
    if (lastResponse.status !== 503 || attempt === 1) {
      return lastResponse;
    }
    await sleep(1800);
  }
  return lastResponse;
}

async function queryGeminiBatch(config, systemPrompt, userPromptText) {
  const encodedModel = encodeURIComponent(config.model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;

  const baseBody = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPromptText }]
      }
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: "application/json"
    }
  };

  const thinkingConfig = getGeminiThinkingConfig(config.model);
  if (thinkingConfig) {
    baseBody.generationConfig.thinkingConfig = thinkingConfig;
  }

  let response = await callGeminiGenerateContent(endpoint, config.apiKey, baseBody, 45000);

  if (response.status === 400 && baseBody.generationConfig.thinkingConfig) {
    let errText = "";
    try {
      const errJson = await response.clone().json();
      errText = errJson?.error?.message || "";
    } catch {}
    if (/thinking/i.test(errText)) {
      if (baseBody.generationConfig.thinkingConfig.thinkingLevel) {
        baseBody.generationConfig.thinkingConfig = { thinkingBudget: 0 };
        response = await callGeminiGenerateContent(endpoint, config.apiKey, baseBody, 45000);
      }
      if (response.status === 400) {
        delete baseBody.generationConfig.thinkingConfig;
        response = await callGeminiGenerateContent(endpoint, config.apiKey, baseBody, 45000);
      }
    }
  }

  if (!response.ok) {
    let apiErrorMsg = "";
    try {
      const errJson = await response.json();
      apiErrorMsg = errJson?.error?.message || "";
    } catch {}

    if (response.status === 400 || response.status === 403) {
      throw new Error(
        `Chave ou requisição do Google Gemini recusada (${response.status}). ${apiErrorMsg}`
      );
    }
    if (response.status === 429) {
      throw new Error(
        "Limite de requisições do Google Gemini atingido (429). Aguarde alguns segundos e tente novamente."
      );
    }
    if (response.status === 503) {
      throw new Error(
        `Modelo "${config.model}" sobrecarregado (503). Abra o popup e clique em "Testar modelos" para escolher um modelo livre.`
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Modelo Gemini "${config.model}" indisponível (404). Clique em "Testar modelos" no popup.`
      );
    }
    throw new Error(
      `Erro na API Gemini (${response.status}): ${apiErrorMsg || response.statusText}`
    );
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  const answerParts = Array.isArray(parts)
    ? parts.filter((p) => !p.thought && typeof p.text === "string")
    : [];
  const fallbackParts = Array.isArray(parts)
    ? parts.filter((p) => typeof p.text === "string")
    : [];
  const content = (answerParts.length > 0 ? answerParts : fallbackParts)
    .map((p) => p.text)
    .join("");

  if (!content) {
    const blockReason = data?.promptFeedback?.blockReason;
    throw new Error(
      blockReason
        ? `Resposta bloqueada pelo Gemini (${blockReason}).`
        : "A API do Google Gemini retornou uma resposta vazia."
    );
  }
  return content;
}

async function queryBatch(settings, config, formMeta, batchQuestions) {
  const systemPrompt = buildSystemPrompt(settings);
  const userPayload = buildUserPayload(formMeta, batchQuestions);
  const userPromptText =
    "Responda todas as perguntas a seguir retornando exclusivamente o JSON especificado:\n" +
    JSON.stringify(userPayload);

  const rawContent =
    config.provider === "gemini"
      ? await queryGeminiBatch(config, systemPrompt, userPromptText)
      : await queryOpenAIBatch(config, systemPrompt, userPromptText);

  const parsed = parseJsonResponse(rawContent);
  return normalizeBatchAnswers(parsed.answers, batchQuestions);
}

function getDisplaySettings(settings, config) {
  return {
    providerLabel: config.providerLabel,
    model: config.model,
    showExplanation: settings.showExplanation !== false,
    highlightOptions: settings.highlightOptions !== false,
    autoFill: Boolean(settings.autoFill),
    autoHideCards: settings.autoHideCards !== false,
    theme: settings.theme || "purple",
    compactMode: Boolean(settings.compactMode)
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.action) return;

  if (message.action === "FETCH_BATCH" || message.action === "FETCH_AI_ANSWERS") {
    (async () => {
      const keepAlive = setInterval(() => {
        chrome.runtime.getPlatformInfo(() => {});
      }, 15000);
      try {
        const settings = await getSettings();
        const config = getActiveProviderConfig(settings);

        if (!config.apiKey) {
          sendResponse({
            ok: false,
            error: `Chave da API (${config.providerLabel}) não configurada. Clique no ícone da extensão para configurar.`
          });
          return;
        }

        const { formTitle, formDescription, questions } = message.payload || {};
        if (!Array.isArray(questions) || questions.length === 0) {
          sendResponse({
            ok: false,
            error: "Nenhuma pergunta encontrada nesta página do Google Forms."
          });
          return;
        }

        const displaySettings = getDisplaySettings(settings, config);
        const batchAnswers = await queryBatch(
          settings,
          config,
          { formTitle, formDescription },
          questions
        );

        sendResponse({
          ok: true,
          answers: batchAnswers,
          settings: displaySettings
        });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || "Erro desconhecido ao consultar a IA."
        });
      } finally {
        clearInterval(keepAlive);
      }
    })();
    return true;
  }

  if (message.action === "LIST_GEMINI_MODELS") {
    (async () => {
      try {
        const apiKey = (message.payload?.geminiApiKey || "").trim();
        if (!apiKey) {
          sendResponse({ ok: false, error: "Informe a chave do Google Gemini primeiro." });
          return;
        }
        const res = await fetchWithTimeout(
          "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
          {
            method: "GET",
            headers: { "x-goog-api-key": apiKey }
          },
          15000
        );
        if (!res.ok) {
          let msg = "";
          try {
            const j = await res.json();
            msg = j?.error?.message || "";
          } catch {}
          sendResponse({
            ok: false,
            error: `Erro ao listar modelos (${res.status}): ${msg || res.statusText}`
          });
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
        sendResponse({ ok: true, models });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err?.message || "Erro de rede ao consultar modelos Gemini."
        });
      }
    })();
    return true;
  }
});
