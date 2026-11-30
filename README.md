# Formulários de Respostas com IA (Google Forms & Microsoft Forms + ChatGPT / Google Gemini)

Extensão do Google Chrome (Manifest V3) que analisa perguntas em questionários do **Google Forms** e **Microsoft Forms** e obtém respostas em tempo real usando **ChatGPT (OpenAI)** ou **Google Gemini**, com **sincronização automática pela conta Google do Chrome**.

## Plataformas Suportadas

- **Google Forms**: `https://docs.google.com/forms/*`
- **Microsoft Forms**: `https://forms.office.com/*`, `https://forms.microsoft.com/*`, `https://forms.cloud.microsoft/*`

## Principais Recursos

- **ChatGPT e Google Gemini integrados**: alterne livremente entre OpenAI (`gpt-4o-mini`, `gpt-4o`, `gpt-4.1-mini`, `gpt-4.1` ou endpoint compatível) e Google Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.8-pro`) com auto-testador (**⚡ Testar modelos e escolher o mais rápido**).
- **Sincronização entre PCs (`chrome.storage.sync`)**: chave de API, modelo, tema e preferências sincronizam automaticamente em todos os PCs logados na mesma conta Google no Chrome (com ID fixo no `manifest.json`).
- **Preenchimento automático (Auto-Fill)**: marca/preenche múltipla escolha, caixas de seleção, lista suspensa, escala linear/NPS, grades/Likert e respostas curtas/parágrafos automaticamente.
- **Modo discreto**: durante a busca exibe apenas um indicador mínimo no canto inferior direito e mantém os cards ocultos após preencher (aperte `Alt + H` se quiser exibir).
- **Personalização visual em tempo real**: 5 temas (**Roxo**, **Escuro**, **Verde**, **Azul** e **Discreto**) + **Modo compacto**.
- **Atalhos e menu de contexto**:
  - `Alt + G` — Obter respostas
  - `Alt + H` — Mostrar / Ocultar cards de resposta
  - Botão direito em qualquer lugar do formulário → **Formulários de Respostas com IA**

## Como Instalar em Qualquer PC

1. Baixe este repositório (**Code → Download ZIP** e extraia, ou `git clone`).
2. Abra o Google Chrome e acesse `chrome://extensions/`.
3. Ative o **Modo do desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta do projeto.
5. Se você já configurou a extensão em outro PC logado na mesma conta Google (com a sincronização do Chrome ativada), suas configurações e chave da API vão sincronizar automaticamente!
