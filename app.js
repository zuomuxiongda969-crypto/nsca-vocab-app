import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const wordListEl = document.getElementById("word-list");
const emptyStateEl = document.getElementById("empty-state");
const searchInputEl = document.getElementById("search-input");

const addDialogEl = document.getElementById("add-dialog");
const addFormEl = document.getElementById("add-form");
const openAddButtonEl = document.getElementById("open-add-button");
const cancelButtonEl = document.getElementById("cancel-button");
const assistButtonEl = document.getElementById("assist-button");
const illustrationButtonEl = document.getElementById("illustration-button");
const illustrationPreviewEl = document.getElementById("illustration-preview");
const addStatusEl = document.getElementById("add-status");

const termEnEl = document.getElementById("term_en");
const termJaEl = document.getElementById("term_ja");
const roleDescriptionEl = document.getElementById("role_description");
const analogyEl = document.getElementById("analogy");

let words = [];
let pendingIllustrationUrl = "";

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function renderWords(list) {
  wordListEl.innerHTML = "";
  emptyStateEl.hidden = list.length > 0 || words.length > 0;

  if (words.length === 0) {
    emptyStateEl.hidden = false;
    emptyStateEl.textContent = "まだ単語がありません。右下の + から追加してください。";
    return;
  }
  if (list.length === 0) {
    emptyStateEl.hidden = false;
    emptyStateEl.textContent = "一致する単語が見つかりません。";
    return;
  }
  emptyStateEl.hidden = true;

  for (const word of list) {
    const li = document.createElement("li");
    li.className = "word-card";
    li.innerHTML = `
      ${
        word.illustration_url
          ? `<img src="${escapeHtml(word.illustration_url)}" alt="${escapeHtml(word.term_en)}のイラスト" />`
          : `<div class="thumb-placeholder"></div>`
      }
      <div class="terms">
        <div class="term-en">${escapeHtml(word.term_en)}</div>
        <div class="term-ja">${escapeHtml(word.term_ja)}</div>
        <div class="details" hidden>
          ${word.role_description ? `<p><span class="label">役割・意味</span>${escapeHtml(word.role_description)}</p>` : ""}
          ${word.analogy ? `<p><span class="label">例え</span>${escapeHtml(word.analogy)}</p>` : ""}
        </div>
      </div>
    `;
    li.addEventListener("click", () => {
      const details = li.querySelector(".details");
      details.hidden = !details.hidden;
    });
    wordListEl.appendChild(li);
  }
}

function applySearch() {
  const query = searchInputEl.value.trim().toLowerCase();
  if (!query) {
    renderWords(words);
    return;
  }
  const filtered = words.filter(
    (w) =>
      w.term_en?.toLowerCase().includes(query) ||
      w.term_ja?.toLowerCase().includes(query)
  );
  renderWords(filtered);
}

async function loadWords() {
  const { data, error } = await supabase
    .from("words")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    emptyStateEl.hidden = false;
    emptyStateEl.textContent = "読み込みに失敗しました。config.jsの設定を確認してください。";
    return;
  }
  words = data ?? [];
  applySearch();
}

function resetForm() {
  addFormEl.reset();
  pendingIllustrationUrl = "";
  illustrationPreviewEl.hidden = true;
  illustrationPreviewEl.src = "";
  addStatusEl.textContent = "";
}

openAddButtonEl.addEventListener("click", () => {
  resetForm();
  addDialogEl.showModal();
});

cancelButtonEl.addEventListener("click", () => {
  addDialogEl.close();
});

searchInputEl.addEventListener("input", applySearch);

async function callEdgeFunction(name, payload) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `${name} failed`);
  }
  return response.json();
}

assistButtonEl.addEventListener("click", async () => {
  if (!termEnEl.value.trim()) {
    addStatusEl.textContent = "先に英単語を入力してください。";
    return;
  }
  assistButtonEl.disabled = true;
  addStatusEl.textContent = "AIが提案を考えています...";
  try {
    const result = await callEdgeFunction("assist-word", {
      term_en: termEnEl.value.trim(),
      term_ja: termJaEl.value.trim(),
    });
    if (result.term_ja && !termJaEl.value.trim()) termJaEl.value = result.term_ja;
    if (result.role_description) roleDescriptionEl.value = result.role_description;
    if (result.analogy) analogyEl.value = result.analogy;
    addStatusEl.textContent = "提案を反映しました。内容を確認して編集してください。";
  } catch (err) {
    console.error(err);
    addStatusEl.textContent = "AI提案の取得に失敗しました。";
  } finally {
    assistButtonEl.disabled = false;
  }
});

illustrationButtonEl.addEventListener("click", async () => {
  if (!termEnEl.value.trim()) {
    addStatusEl.textContent = "先に英単語を入力してください。";
    return;
  }
  illustrationButtonEl.disabled = true;
  addStatusEl.textContent = "イラストを生成しています...";
  try {
    const result = await callEdgeFunction("generate-illustration", {
      term_en: termEnEl.value.trim(),
      term_ja: termJaEl.value.trim(),
      role_description: roleDescriptionEl.value.trim(),
      analogy: analogyEl.value.trim(),
    });
    pendingIllustrationUrl = result.url;
    illustrationPreviewEl.src = result.url;
    illustrationPreviewEl.hidden = false;
    addStatusEl.textContent = "イラストを生成しました。";
  } catch (err) {
    console.error(err);
    addStatusEl.textContent = "イラスト生成に失敗しました。";
  } finally {
    illustrationButtonEl.disabled = false;
  }
});

addFormEl.addEventListener("submit", async (event) => {
  const termEn = termEnEl.value.trim();
  const termJa = termJaEl.value.trim();
  if (!termEn || !termJa) {
    event.preventDefault();
    addStatusEl.textContent = "英単語と日本語訳は必須です。";
    return;
  }

  event.preventDefault();
  const saveButton = document.getElementById("save-button");
  saveButton.disabled = true;
  addStatusEl.textContent = "保存しています...";

  const { error } = await supabase.from("words").insert({
    term_en: termEn,
    term_ja: termJa,
    role_description: roleDescriptionEl.value.trim() || null,
    analogy: analogyEl.value.trim() || null,
    illustration_url: pendingIllustrationUrl || null,
  });

  saveButton.disabled = false;

  if (error) {
    console.error(error);
    addStatusEl.textContent = "保存に失敗しました。";
    return;
  }

  addDialogEl.close();
  await loadWords();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((err) => console.error(err));
  });
}

loadWords();
