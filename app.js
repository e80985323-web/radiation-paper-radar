const state = {
  index: null,
  report: null,
  selectedDate: null,
  query: "",
  activeTag: "全部",
};

const FIXED_TOPIC_KEYWORDS = [
  "SPND",
  "自供电中子探测器",
  "self-powered neutron detector",
];

const elements = {
  dateSelect: document.querySelector("#date-select"),
  searchInput: document.querySelector("#search-input"),
  topicMenu: document.querySelector("#topic-menu"),
  topicCurrent: document.querySelector("#topic-current"),
  tagFilters: document.querySelector("#tag-filters"),
  tagPreview: document.querySelector("#tag-preview"),
  resetButton: document.querySelector("#reset-button"),
  appendixStats: document.querySelector("#appendix-stats"),
  historyList: document.querySelector("#history-list"),
  featuredPaper: document.querySelector("#featured-paper"),
  resultCount: document.querySelector("#result-count"),
  reportStatus: document.querySelector("#report-status"),
  paperGrid: document.querySelector("#paper-grid"),
  emptyState: document.querySelector("#empty-state"),
  researchInsights: document.querySelector("#research-insights"),
  relatedWorkMeta: document.querySelector("#related-work-meta"),
  relatedWorkContent: document.querySelector("#related-work-content"),
  publicationOpportunitiesMeta: document.querySelector("#publication-opportunities-meta"),
  publicationOpportunitiesContent: document.querySelector("#publication-opportunities-content"),
  ideasSection: document.querySelector("#ideas-section"),
  ideasList: document.querySelector("#ideas-list"),
  updatedAt: document.querySelector("#updated-at"),
  errorBanner: document.querySelector("#error-banner"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeHref(value) {
  const text = String(value ?? "");
  return /^https?:\/\//i.test(text) ? text : "#";
}

function openPaperLink(href) {
  const target = safeHref(href);
  if (target === "#") return;
  const link = document.createElement("a");
  link.href = target;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

function bindCardNavigation(container) {
  container.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest(".featured-card, .paper-card");
    if (!card || !container.contains(card) || target.closest("a, button, summary, details")) return;
    openPaperLink(card.dataset.paperHref);
  });
  container.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target instanceof Element ? event.target.closest(".featured-card, .paper-card") : null;
    if (!card || event.target !== card || !container.contains(card)) return;
    event.preventDefault();
    openPaperLink(card.dataset.paperHref);
  });
}

function formatDate(dateText) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText || "")) return dateText || "—";
  const date = new Date(`${dateText}T00:00:00+08:00`);
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

function showError(message) {
  elements.errorBanner.hidden = false;
  elements.errorBanner.textContent = message;
}

function clearError() {
  elements.errorBanner.hidden = true;
  elements.errorBanner.textContent = "";
}

async function fetchJson(path) {
  const response = await fetch(`./${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path} (${response.status})`);
  return response.json();
}

function reportEntries() {
  return Array.isArray(state.index?.reports) ? state.index.reports : [];
}

function setupDateSelect() {
  const reports = reportEntries();
  elements.dateSelect.innerHTML = reports.map((item) => (
    `<option value="${escapeHtml(item.date)}">${escapeHtml(formatDate(item.date))} · ${escapeHtml(item.article_count)}</option>`
  )).join("");
  state.selectedDate = state.index?.latest_date || reports[0]?.date || null;
  elements.dateSelect.value = state.selectedDate || "";
}

function allTags() {
  return ["全部", ...FIXED_TOPIC_KEYWORDS];
}

function renderTagFilters() {
  const tags = allTags();
  const buttonMarkup = (tag, className) => (
    `<button class="${className} ${tag === state.activeTag ? "active" : ""}" type="button" data-tag="${escapeHtml(tag)}" aria-pressed="${tag === state.activeTag}">${escapeHtml(tag)}</button>`
  );
  const selectTag = (event) => {
    state.activeTag = event.currentTarget.dataset.tag || "全部";
    elements.topicMenu.open = false;
    renderTagFilters();
    renderArticles();
    document.querySelector("#papers")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  elements.topicCurrent.textContent = state.activeTag;
  elements.tagFilters.innerHTML = tags.map((tag) => buttonMarkup(tag, "tag-filter")).join("");
  elements.tagPreview.innerHTML = tags.slice(1).map((tag) => buttonMarkup(tag, "topic-preview-filter")).join("");
  elements.tagFilters.querySelectorAll("[data-tag]").forEach((button) => button.addEventListener("click", selectTag));
  elements.tagPreview.querySelectorAll("[data-tag]").forEach((button) => button.addEventListener("click", selectTag));
}

function reportMetadata() {
  return state.report?.metadata || {};
}

function sourceSummary(metadata) {
  const labels = {
    crossref: "Crossref",
    europepmc: "Europe PMC",
    semanticscholar: "Semantic Scholar",
    openalex: "OpenAlex",
    biorxiv: "bioRxiv",
  };
  return Object.entries(metadata.source_counts || {})
    .filter(([, count]) => Number(count) > 0)
    .map(([name, count]) => `${labels[name] || name} ${count}`)
    .join(" · ") || "—";
}

function numericScore(value, status) {
  if (status === "not_scored" || (typeof value !== "number" && (typeof value !== "string" || !value.trim()))) return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function historyScoreLabel(item) {
  if (Number(item.article_count) === 0) return "—";
  const score = numericScore(item.top_score, item.score_status);
  // Older indexes used zero as a placeholder without recording scoring status.
  if (score === null || (score === 0 && !item.score_status)) return "未评分";
  return `最高 ${score}`;
}

function evidenceTier(article) {
  const level = String(article.evidence_level || "").toLowerCase().replace(/[\s-]+/g, "_");
  const fullTextReviewed = article.full_text_reviewed === true
    || article.full_text_reviewed === "true"
    || ["full_text", "full_text_reviewed", "fulltext", "fulltext_reviewed"].includes(level);
  if (fullTextReviewed) {
    return { key: "full_text", label: "全文复核", title: "已阅读并核对可用论文全文" };
  }
  if (article.score_status === "evidence_reviewed" || ["abstract_sources", "abstract_plus_sources", "source_reviewed"].includes(level)) {
    return { key: "abstract_sources", label: "摘要与来源复核", title: "已复核公开摘要、DOI 与可靠来源" };
  }
  return { key: "abstract", label: "摘要级复核", title: "当前内容主要依据公开摘要，尚未完成来源级复核" };
}

function evidenceCounts(articles) {
  const counts = { abstract: 0, abstract_sources: 0, full_text: 0 };
  articles.forEach((article) => { counts[evidenceTier(article).key] += 1; });
  return counts;
}

function evidenceSummary(articles) {
  const counts = evidenceCounts(articles);
  return [
    counts.full_text ? `全文复核 ${counts.full_text}篇` : "",
    counts.abstract_sources ? `摘要与来源复核 ${counts.abstract_sources}篇` : "",
    counts.abstract ? `摘要级复核 ${counts.abstract}篇` : "",
  ].filter(Boolean).join(" · ") || "暂无复核记录";
}

function evidenceStatus(article) {
  const needsVerification = Array.isArray(article.needs_verification) ? article.needs_verification : [];
  const tier = evidenceTier(article);
  const classNames = [];
  if (tier.key !== "abstract") classNames.push("reviewed");
  if (needsVerification.length) classNames.push("needs-review");
  const title = needsVerification.length
    ? `${tier.title}；仍需核实：${needsVerification.join("；")}`
    : tier.title;
  return `<span class="evidence-status ${classNames.join(" ")}" title="${escapeHtml(title)}">${tier.label}</span>`;
}

function summarizeWindow(windowText) {
  const text = String(windowText || "");
  if (!text) return "—";
  if (text.includes("最近7天")) return "近 7 日 · 自动扩展";
  if (text.includes("近24小时")) return "近 24 小时优先";
  return text;
}

function renderAppendix() {
  const metadata = reportMetadata();
  const articles = state.report?.articles || [];
  const scores = articles.map((item) => numericScore(item.recommendation_score, item.score_status)).filter((score) => score !== null);
  const topScore = scores.length ? Math.max(...scores) : null;
  const windowText = metadata.window || "";
  const windowSummary = summarizeWindow(windowText);
  const pendingCount = articles.filter((article) => Array.isArray(article.needs_verification) && article.needs_verification.length > 0).length;
  const reviewedLabel = `${evidenceSummary(articles)}${pendingCount ? ` · ${pendingCount}篇仍待核实` : ""}`;
  const candidatePath = [metadata.retrieved_count, metadata.screened_count, articles.length]
    .map((value) => value ?? "—")
    .join(" → ");
  const stats = [
    ["数据状态", reviewedLabel],
    ["候选路径", candidatePath],
    ["最高分", articles.length ? (topScore === null ? "未评分" : `${topScore} / 100`) : "—"],
    ["检索窗口", windowSummary],
    ["来源", sourceSummary(metadata)],
  ];
  const warnings = Array.isArray(metadata.warnings) ? metadata.warnings : [];
  elements.appendixStats.innerHTML = `
    <div class="provenance-grid">${stats.map(([label, value]) => `<div class="provenance-item"><span class="provenance-label">${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>
    <p class="provenance-note">如有评分，仅用于阅读排序；未评分不代表零分。具体结论请以原文为准。每张卡片均保留 DOI / 原文入口。</p>
    ${warnings.length ? `<details class="provenance-notes"><summary>查看本期检索说明</summary>${renderList(warnings)}</details>` : ""}
  `;
}

function searchableText(article) {
  return [
    article.title,
    article.chinese_title,
    article.journal,
    article.why_worth_reading,
    ...(article.tags || []),
    ...(article.core_findings || []),
  ].join(" ").toLocaleLowerCase("zh-CN");
}

function filteredArticles() {
  const query = state.query.trim().toLocaleLowerCase("zh-CN");
  return (state.report?.articles || []).filter((article) => {
    const tagMatch = state.activeTag === "全部"
      || searchableText(article).includes(state.activeTag.toLocaleLowerCase("zh-CN"));
    const queryMatch = !query || searchableText(article).includes(query);
    return tagMatch && queryMatch;
  });
}

function renderList(items, className = "") {
  if (!items?.length) return "";
  return `<ul class="${className}">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function textList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  const text = String(value ?? "").trim();
  return text ? [text] : [];
}

function renderInsightList(value, className = "insight-list") {
  return renderList(textList(value), className);
}

function renderInsightField(label, value) {
  const values = textList(value);
  if (!values.length) return "";
  return `<div class="insight-field"><dt>${escapeHtml(label)}</dt><dd>${renderInsightList(values)}</dd></div>`;
}

function renderInsightTakeaway(label, ...candidates) {
  const text = candidates.map((candidate) => textList(candidate)[0]).find(Boolean);
  if (!text) return "";
  return `<p class="insight-takeaway"><span class="insight-takeaway-label">${escapeHtml(label)}</span>${escapeHtml(text)}</p>`;
}

function renderInsightDisclosure(label, content, className = "") {
  if (!String(content ?? "").trim()) return "";
  const classes = ["insight-disclosure", className].filter(Boolean).join(" ");
  return `<details class="${classes}"><summary>${escapeHtml(label)}</summary><div class="insight-disclosure-content">${content}</div></details>`;
}

function evidenceHref(paper) {
  const direct = safeHref(paper?.url);
  if (direct !== "#") return direct;
  const doi = String(paper?.doi ?? "").trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "");
  return /^10\.\S+$/i.test(doi) ? safeHref(`https://doi.org/${doi}`) : "#";
}

function renderEvidenceLinks(papers) {
  const entries = Array.isArray(papers) ? papers.filter((paper) => paper && typeof paper === "object") : [];
  if (!entries.length) return `<p class="insight-no-data">暂未列出可访问的支撑论文。</p>`;
  return `<ul class="insight-evidence-list">${entries.map((paper) => {
    const href = evidenceHref(paper);
    const metadata = [paper.year, paper.relation].map((item) => String(item ?? "").trim()).filter(Boolean).join(" · ");
    const titleMarkup = href === "#"
      ? "相关文献"
      : `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">查看原文 <span aria-hidden="true">↗</span></a>`;
    return `<li><span class="insight-evidence-title">${titleMarkup}</span>${metadata ? `<span class="insight-evidence-meta">${escapeHtml(metadata)}</span>` : ""}</li>`;
  }).join("")}</ul>`;
}

function renderInsightUnavailable(reason, fallback) {
  return `<div class="insight-unavailable"><p>${escapeHtml(reason || fallback)}</p><span>本期不沿用前一天的判断。</span></div>`;
}

function renderRelatedWork() {
  const review = state.report?.related_work_review;
  const fallback = "本期日报生成时尚未接入联网查新结果，不能把历史内容补写成当天判断。";
  if (!review || typeof review !== "object") {
    elements.relatedWorkMeta.textContent = "暂无可靠判断";
    elements.relatedWorkContent.innerHTML = renderInsightUnavailable("", fallback);
    return;
  }
  const status = String(review.status || "").toLowerCase();
  if (status === "no_reliable_judgment") {
    elements.relatedWorkMeta.textContent = "本期不下结论";
    elements.relatedWorkContent.innerHTML = renderInsightUnavailable(review.reason, "本期暂无足够证据形成可靠查新判断。");
    return;
  }
  const themes = Array.isArray(review.themes) ? review.themes.filter((theme) => theme && typeof theme === "object") : [];
  if (status !== "evidence_reviewed" || !themes.length) {
    elements.relatedWorkMeta.textContent = "暂无可靠判断";
    elements.relatedWorkContent.innerHTML = renderInsightUnavailable("", fallback);
    return;
  }
  const isHistoricalBackfill = review.review_type === "historical_backfill";
  const metadata = isHistoricalBackfill
    ? [
      "历史回溯查新",
      review.searched_at ? `检索日期 ${review.searched_at}` : "",
      Number.isInteger(review.candidate_count) && Number.isInteger(review.verified_count)
        ? `候选/核实 ${review.candidate_count}/${review.verified_count} 篇`
        : "",
    ].map((item) => String(item ?? "").trim()).filter(Boolean)
    : [
      "联网查新",
      Number.isInteger(review.candidate_count) ? `候选 ${review.candidate_count} 篇` : "",
      Number.isInteger(review.verified_count) ? `核实 ${review.verified_count} 篇` : "",
    ].map((item) => String(item ?? "").trim()).filter(Boolean);
  elements.relatedWorkMeta.textContent = metadata.join(" · ") || "联网查新已完成";
  const anchorLine = isHistoricalBackfill
    ? `<p class="insight-source-line">检索锚点：${escapeHtml(state.report?.date || "本期")} 日报中的 ${Number.isInteger(review.anchor_article_count) ? review.anchor_article_count : "本期"} 篇论文。以上为 ${escapeHtml(review.searched_at || "历史回溯")} 检索形成的判断，并非当日已发布的查新结论。</p>`
    : "";
  const searchScopeLine = isHistoricalBackfill && textList(review.search_scope).length
    ? `<p class="insight-source-line">逐主题检索：${escapeHtml(textList(review.search_scope).join("；"))}</p>`
    : "";
  const searchWindowLine = review.search_window
    ? `<p class="insight-source-line">检索范围：${escapeHtml(review.search_window)}</p>`
    : "";
  const sourceLine = textList(review.searched_sources).length
    ? `<p class="insight-source-line">检索来源：${escapeHtml(textList(review.searched_sources).join(" · "))}</p>`
    : "";
  const limitations = textList(review.limitations);
  const limitationsMarkup = limitations.length
    ? `<div class="insight-limitations"><p class="insight-field-label">查新边界与限制</p>${renderInsightList(limitations)}</div>`
    : "";
  const methodNotes = [anchorLine, searchScopeLine, searchWindowLine, sourceLine, limitationsMarkup].filter(Boolean).join("");
  const methodDisclosure = renderInsightDisclosure("查看检索范围与局限", methodNotes, "insight-method-disclosure");
  elements.relatedWorkContent.innerHTML = `
    ${methodDisclosure}
    <div class="insight-theme-list">
      ${themes.map((theme, index) => {
        const details = `
          <dl class="insight-fields">
            ${renderInsightField("相关工作已经做到哪里", theme.related_work_status)}
            ${renderInsightField("当天论文带来的进展", theme.today_increment)}
            ${renderInsightField("仍有研究价值的缺口", theme.research_gap)}
            ${renderInsightField("二次研究判断", theme.secondary_judgment)}
            ${renderInsightField("建议论文切口", theme.paper_angle)}
            ${renderInsightField("最低验证要求", theme.minimum_validation)}
            ${renderInsightField("新颖性风险", theme.novelty_risk)}
          </dl>
          <div class="insight-evidence"><p class="insight-field-label">代表性工作</p>${renderEvidenceLinks(theme.representative_works)}</div>`;
        return `
          <article class="insight-theme">
            <div class="insight-theme-heading">
              <div class="insight-theme-title"><span class="insight-index">${String(index + 1).padStart(2, "0")}</span><h3>${escapeHtml(theme.title || `研究主题 ${index + 1}`)}</h3></div>
              ${theme.confidence ? `<span class="insight-confidence">${escapeHtml(theme.confidence)}</span>` : ""}
            </div>
            ${renderInsightTakeaway("判断摘要", theme.secondary_judgment, theme.research_gap, theme.today_increment)}
            ${renderInsightDisclosure("展开查新依据与完整判断", details)}
          </article>`;
      }).join("")}
    </div>
  `;
}

function renderPublicationOpportunities() {
  const report = state.report?.publication_opportunities;
  const fallback = "本期日报生成时尚未接入联网查新结果，不能把历史内容补写成当天判断。";
  if (!report || typeof report !== "object") {
    elements.publicationOpportunitiesMeta.textContent = "暂无可靠判断";
    elements.publicationOpportunitiesContent.innerHTML = renderInsightUnavailable("", fallback);
    return;
  }
  const status = String(report.status || "").toLowerCase();
  if (status === "no_reliable_judgment") {
    elements.publicationOpportunitiesMeta.textContent = "本期不下结论";
    elements.publicationOpportunitiesContent.innerHTML = renderInsightUnavailable(report.reason, "本期暂无足够证据形成可靠发文判断。");
    return;
  }
  const opportunities = Array.isArray(report.opportunities)
    ? report.opportunities.filter((opportunity) => opportunity && typeof opportunity === "object")
    : [];
  if (status !== "evidence_reviewed" || !opportunities.length) {
    elements.publicationOpportunitiesMeta.textContent = "暂无可靠判断";
    elements.publicationOpportunitiesContent.innerHTML = renderInsightUnavailable("", fallback);
    return;
  }
  const isHistoricalBackfill = report.review_type === "historical_backfill";
  const historicalMeta = isHistoricalBackfill
    ? ["历史回溯研判", report.searched_at ? `检索日期 ${report.searched_at}` : "", `依据${state.report?.date || "本期日报"}日报${Number.isInteger(report.anchor_article_count) ? report.anchor_article_count : "本期"}篇论文`]
    : [];
  elements.publicationOpportunitiesMeta.textContent = isHistoricalBackfill
    ? historicalMeta.filter(Boolean).join(" · ")
    : `${opportunities.length} 个方向 · 基于当日论文`;
  elements.publicationOpportunitiesContent.innerHTML = `
    ${report.overall_judgment ? `<p class="insight-overall"><span class="insight-takeaway-label">总体判断</span>${escapeHtml(report.overall_judgment)}</p>` : ""}
    <div class="insight-opportunity-list">
      ${opportunities.map((opportunity, index) => {
        const details = `
          <dl class="insight-fields">
            ${renderInsightField("研究空白", opportunity.research_gap)}
            ${renderInsightField("为什么值得开展", opportunity.why_worth_doing)}
            ${renderInsightField("建议工作", opportunity.recommended_work)}
            ${renderInsightField("可形成的论文贡献", opportunity.paper_contribution)}
            ${renderInsightField("当日文献依据", opportunity.daily_evidence)}
            ${renderInsightField("主要风险", opportunity.main_risks)}
          </dl>
          <div class="insight-evidence"><p class="insight-field-label">支撑论文</p>${renderEvidenceLinks(opportunity.evidence_papers)}</div>`;
        return `
          <article class="insight-opportunity">
            <div class="insight-theme-heading">
              <div class="insight-theme-title"><span class="insight-index">${String(index + 1).padStart(2, "0")}</span><h3>${escapeHtml(opportunity.title || `研究机会 ${index + 1}`)}</h3></div>
              ${opportunity.article_type ? `<span class="insight-confidence">${escapeHtml(opportunity.article_type)}</span>` : ""}
            </div>
            ${renderInsightTakeaway("发文价值", opportunity.paper_contribution, opportunity.why_worth_doing, opportunity.recommended_work)}
            ${renderInsightDisclosure("展开研究设计与文献依据", details)}
          </article>`;
      }).join("")}
    </div>
  `;
}

function renderResearchInsights() {
  elements.researchInsights.hidden = false;
  renderRelatedWork();
  renderPublicationOpportunities();
}

function renderDetailContent(article) {
  const terms = article.term_explanations || [];
  const inspiration = article.research_inspiration || {};
  const hasInspiration = Object.keys(inspiration).length > 0;
  if (!terms.length && !hasInspiration) return "";
  const termMarkup = terms.length ? `
    <h4>术语双重解释</h4>
    ${terms.map((term) => `<div class="term"><strong>${escapeHtml(term.term)}</strong><p><em>学术：</em>${escapeHtml(term.academic_explanation)}</p><p><em>大白话：</em>${escapeHtml(term.plain_explanation)}</p></div>`).join("")}
  ` : "";
  const inspirationLabels = {
    experimental_design: "实验设计",
    methods: "方法借鉴",
    key_entities_mechanisms: "关键对象与机制",
    target_system: "目标体系",
    future_direction: "未来方向",
    paper_potential: "论文潜力",
    limitations_validation: "局限与验证",
  };
  const inspirationMarkup = hasInspiration ? `
    <h4>研究启发</h4>
    ${Object.entries(inspiration).map(([key, values]) => `<p><strong>${escapeHtml(inspirationLabels[key] || key)}</strong></p>${renderList(values)}`).join("")}
  ` : "";
  return `${termMarkup}${inspirationMarkup}`;
}

function renderDetails(article, extraFindings = []) {
  const content = renderDetailContent(article);
  const findingsMarkup = extraFindings.length ? `<h4>更多摘要要点</h4>${renderList(extraFindings)}` : "";
  if (!content && !findingsMarkup) return "";
  return `<details class="details"><summary>展开完整解读</summary><div class="details-content">${findingsMarkup}${content}</div></details>`;
}

function renderFeaturedDetails(article) {
  const findings = (article.core_findings || []).slice(0, 3);
  const content = renderDetailContent(article);
  if (!findings.length && !content) return "";
  return `
    <details class="featured-details">
      <summary>展开摘要要点、术语解释与研究启发</summary>
      <div class="featured-details-content">
        ${findings.length ? `<section class="featured-detail-group"><h4>摘要要点</h4>${renderList(findings, "featured-finding-list")}</section>` : ""}
        ${content}
      </div>
    </details>`;
}

function renderFeaturedArticle(article) {
  if (!article) {
    elements.featuredPaper.hidden = true;
    elements.featuredPaper.innerHTML = "";
    return;
  }
  const score = numericScore(article.recommendation_score, article.score_status);
  const href = safeHref(article.url);
  const title = article.chinese_title || "中文题名待补充";
  const summary = article.why_worth_reading || article.core_findings?.[0] || "暂无摘要说明。";
  const journal = article.journal || "期刊待核实";
  const date = article.publication_date || "日期待核实";
  const tags = article.tags || [];
  elements.featuredPaper.hidden = false;
  elements.featuredPaper.innerHTML = `
    <article class="featured-card" role="link" tabindex="0" data-paper-href="${escapeHtml(href)}" aria-label="打开论文：${escapeHtml(title)}">
      <div class="featured-visual" aria-hidden="true">
        <div class="detector-graphic"><span class="detector-core"></span><span class="detector-node node-a"></span><span class="detector-node node-b"></span><span class="detector-node node-c"></span></div>
      </div>
      <div class="featured-copy">
        <h3>${escapeHtml(title)}</h3>
        <p class="featured-summary">${escapeHtml(summary)}</p>
        ${tags.length ? `<div class="tag-row featured-tag-row">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
        <div class="featured-meta"><span>${escapeHtml(journal)}</span><span>${escapeHtml(date)}</span><span>${escapeHtml(article.article_type || "论文")}</span></div>
        <div class="featured-bottom"><span class="featured-score">${escapeHtml(score === null ? "本期推荐 · 未评分" : `TOP1 ${score} 分`)}</span>${evidenceStatus(article)}<a class="featured-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">阅读原文 <span aria-hidden="true">↗</span></a></div>
      </div>
      ${renderFeaturedDetails(article)}
    </article>`;
}

function renderPaperCard(article) {
  const score = numericScore(article.recommendation_score, article.score_status);
  const href = safeHref(article.url);
  const title = article.chinese_title || "中文题名待补充";
  const topBadge = article.top3_reason ? `<span class="top-badge">重点推荐</span>` : "";
  const findings = (article.core_findings || []).slice(0, 2);
  const extraFindings = (article.core_findings || []).slice(2);
  const tags = article.tags || [];
  return `
    <div class="paper-entry">
      <div class="paper-entry-heading">
        <h3 class="paper-entry-title">${escapeHtml(title)}</h3>
        <a class="paper-entry-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">打开 DOI / 原文 <span aria-hidden="true">↗</span></a>
      </div>
      <article class="paper-card" role="link" tabindex="0" data-paper-href="${escapeHtml(href)}" aria-label="打开论文：${escapeHtml(title)}">
        <div class="paper-meta"><span>${escapeHtml(article.journal || "期刊待核实")}</span><span>${escapeHtml(article.publication_date || "日期待核实")}</span><span>${escapeHtml(article.article_type || "论文")}</span></div>
        ${tags.length ? `<div class="tag-row">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
        ${article.why_worth_reading ? `<p class="why">${escapeHtml(article.why_worth_reading)}</p>` : ""}
        ${renderList(findings, "finding-list")}
        ${renderDetails(article, extraFindings)}
        <div class="paper-footer"><div class="paper-footer-leading"><span class="score">${escapeHtml(score === null ? "未评分" : `${score} 分`)}</span>${topBadge}${evidenceStatus(article)}</div></div>
      </article>
    </div>`;
}

function renderArticles() {
  const articles = filteredArticles();
  elements.resultCount.textContent = String(state.report?.articles?.length || 0);
  elements.emptyState.hidden = articles.length > 0;
  renderFeaturedArticle(articles[0]);
  elements.paperGrid.innerHTML = articles.slice(1).map(renderPaperCard).join("");
}

function renderHistory() {
  const reports = reportEntries();
  elements.historyList.innerHTML = reports.length ? reports.map((item) => {
    const active = item.date === state.selectedDate;
    return `
      <button class="history-row${active ? " active" : ""}" type="button" data-history-date="${escapeHtml(item.date)}" aria-pressed="${active}">
        <span class="history-date"><strong>${escapeHtml(formatDate(item.date))}</strong><small>${escapeHtml(item.date)}</small></span>
        <span class="history-stats"><b>${escapeHtml(item.article_count)}</b><span>精选</span><span>${escapeHtml(historyScoreLabel(item))}</span></span>
        <span class="history-action">${active ? "当前日报" : "查看"}<span aria-hidden="true">→</span></span>
      </button>`;
  }).join("") : `<p class="history-empty">暂无历史日报。</p>`;
}

function renderIdeas() {
  const ideas = state.report?.research_ideas || [];
  elements.ideasSection.hidden = ideas.length === 0;
  elements.ideasList.innerHTML = ideas.map((idea) => `
    <article class="idea">
      <p>${escapeHtml(idea)}</p>
    </article>`).join("");
}

function renderReportChrome() {
  elements.updatedAt.textContent = state.report?.published_at ? `更新于 ${new Date(state.report.published_at).toLocaleString("zh-CN")}` : "—";
  const articles = state.report?.articles || [];
  const pendingCount = articles.filter((article) => Array.isArray(article.needs_verification) && article.needs_verification.length > 0).length;
  elements.reportStatus.textContent = `${evidenceSummary(articles)}${pendingCount ? ` · ${pendingCount}篇待核实` : ""}`;
  elements.reportStatus.classList.toggle("needs-review", pendingCount > 0);
  document.title = "Research Paper Daily";
}

function renderAll() {
  clearError();
  renderReportChrome();
  renderAppendix();
  renderTagFilters();
  renderArticles();
  renderResearchInsights();
  renderHistory();
  renderIdeas();
}

async function loadReport(date) {
  const entry = reportEntries().find((item) => item.date === date);
  if (!entry) throw new Error(`找不到 ${date} 的日报`);
  state.selectedDate = date;
  state.report = await fetchJson(`data/${entry.path}`);
  state.query = "";
  elements.searchInput.value = "";
  state.activeTag = "全部";
  renderAll();
}

async function start() {
  try {
    state.index = await fetchJson("data/index.json");
    setupDateSelect();
    if (!state.selectedDate) {
      showError("还没有可展示的日报，请先运行一次公开数据构建脚本。");
      return;
    }
    await loadReport(state.selectedDate);
  } catch (error) {
    showError(`日报读取失败：${error.message}。请确认站点已包含 data/index.json，并通过 HTTP 服务访问。`);
  }
}

elements.dateSelect.addEventListener("change", () => loadReport(elements.dateSelect.value).catch((error) => showError(`日报读取失败：${error.message}`)));
elements.historyList.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-history-date]") : null;
  if (!target) return;
  const date = target.dataset.historyDate;
  if (!date || date === state.selectedDate) return;
  elements.dateSelect.value = date;
  loadReport(date)
    .then(() => document.querySelector("#papers")?.scrollIntoView({ behavior: "smooth", block: "start" }))
    .catch((error) => showError(`日报读取失败：${error.message}`));
});
elements.searchInput.addEventListener("input", (event) => {
  state.query = event.target.value || "";
  renderArticles();
});
elements.resetButton.addEventListener("click", () => {
  state.query = "";
  state.activeTag = "全部";
  elements.searchInput.value = "";
  renderTagFilters();
  renderArticles();
});
document.addEventListener("click", (event) => {
  if (!elements.topicMenu.open) return;
  if (event.target instanceof Node && !elements.topicMenu.contains(event.target)) {
    elements.topicMenu.open = false;
  }
});

bindCardNavigation(elements.featuredPaper);
bindCardNavigation(elements.paperGrid);

start();
