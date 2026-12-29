/**
 * Exports a complete, multi-page, print-ready Candidate Dossier as PDF
 * via a clean hidden same-origin iframe (eliminates modal clipping, fixed-position
 * overlay repetition, dimmed background bleed, and popup-blocker issues).
 */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function parseProjects(raw) {
  if (!raw) return [];
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      list = raw
        .split(';')
        .map((item) => item.trim())
        .filter(Boolean)
        .map((title) => ({ title, link: null, highlights: [] }));
    }
  }
  return list
    .map((p) => {
      if (typeof p === 'object' && p !== null) {
        const highlights = Array.isArray(p.highlights)
          ? p.highlights.filter(Boolean)
          : p.description
          ? [String(p.description)]
          : [];
        return {
          title: String(p.title || '').trim(),
          link: p.link ? String(p.link).trim() : '',
          highlights,
        };
      }
      return { title: String(p).trim(), link: '', highlights: [] };
    })
    .filter((p) => p.title);
}

function buildDossierHtml(dossierData, jobTitleFallback = '') {
  const cand = dossierData?.candidate || {};
  const jobTitle = dossierData?.job_title || jobTitleFallback || 'Requisition';
  const generatedAt = new Date().toLocaleString();

  const skills = (cand.skills || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const certifications = (cand.certifications || '')
    .split(';')
    .map((c) => c.trim())
    .filter(Boolean);

  const projects = parseProjects(cand.projects);
  const matchedSkills = Array.isArray(dossierData?.matched_skills) ? dossierData.matched_skills : [];
  const missingSkills = Array.isArray(dossierData?.missing_skills) ? dossierData.missing_skills : [];
  const questions = Array.isArray(dossierData?.questions) ? dossierData.questions : [];
  const interviewReport = dossierData?.latest_interview_report || null;
  const voiceReport = dossierData?.latest_voice_screening || null;
  const officialAssessment = dossierData?.latest_official_assessment || null;

  const subMetrics = [];
  if (dossierData?.skill_match_score != null) {
    subMetrics.push(`Skill Match <strong>${escapeHtml(dossierData.skill_match_score)}%</strong>`);
  }
  if (dossierData?.experience_match_score != null) {
    subMetrics.push(`Exp Match <strong>${escapeHtml(dossierData.experience_match_score)}%</strong>`);
  }
  if (dossierData?.semantic_similarity != null) {
    subMetrics.push(`Vector Fit <strong>${escapeHtml(dossierData.semantic_similarity)}%</strong>`);
  }
  if (dossierData?.scoring_engine) {
    subMetrics.push(`<span class="muted">${escapeHtml(dossierData.scoring_engine)}</span>`);
  }

  const safeTitle = `${(cand.name || 'Candidate').replace(/[^a-zA-Z0-9_-]+/g, '_')}_${jobTitle
    .replace(/[^a-zA-Z0-9_-]+/g, '_')}_Dossier`;

  const tagsHtml = (items, cls = 'tag') =>
    items.map((item) => `<span class="${cls}">${escapeHtml(item)}</span>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(safeTitle)}</title>
  <style>
    @page {
      size: A4;
      margin: 12mm 14mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #20313B;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.48;
    }
    .doc {
      width: 100%;
    }
    .brand-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      margin-bottom: 14px;
      border-bottom: 2px solid #176B87;
    }
    .brand-title {
      font-size: 12px;
      font-weight: 700;
      color: #176B87;
      letter-spacing: 0.02em;
    }
    .brand-sub {
      font-size: 9.5px;
      color: #657780;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 14px;
    }
    .cand-name {
      font-size: 20px;
      font-weight: 700;
      color: #20313B;
      margin: 0 0 4px 0;
      line-height: 1.2;
    }
    .rec-pill {
      display: inline-block;
      margin-left: 8px;
      padding: 2px 8px;
      border-radius: 5px;
      font-size: 10px;
      font-weight: 600;
      background: #EAF1F4;
      color: #176B87;
      border: 1px solid #DCE5E9;
      vertical-align: middle;
    }
    .meta {
      font-size: 10.5px;
      color: #657780;
      margin: 2px 0;
    }
    .file-chip {
      padding: 5px 10px;
      border-radius: 6px;
      background: #F7F9FA;
      border: 1px solid #DCE5E9;
      font-size: 10px;
      font-weight: 500;
      color: #20313B;
      max-width: 240px;
      word-break: break-all;
      text-align: right;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border: 1px solid #DCE5E9;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .kpi-cell {
      padding: 9px 11px;
      border-right: 1px solid #DCE5E9;
      background: #FFFFFF;
    }
    .kpi-cell:last-child {
      border-right: none;
    }
    .kpi-label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #657780;
      margin-bottom: 3px;
    }
    .kpi-val {
      font-size: 14px;
      font-weight: 700;
      color: #20313B;
    }
    .kpi-val-sm {
      font-size: 11px;
      font-weight: 600;
      color: #20313B;
    }
    .bar-track {
      width: 100%;
      height: 6px;
      background: #EAF1F4;
      border-radius: 99px;
      overflow: hidden;
      margin: 4px 0 3px 0;
    }
    .bar-fill {
      height: 100%;
      border-radius: 99px;
      background: #176B87;
    }
    .sub-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      font-size: 10px;
      color: #657780;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid #DCE5E9;
    }
    .sub-strip strong {
      color: #20313B;
    }
    .muted {
      color: #91A0A8;
    }
    .section {
      margin-bottom: 14px;
    }
    .section-title {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #657780;
      margin: 0 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #EAF1F4;
      break-after: avoid;
      page-break-after: avoid;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .tag {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 5px;
      background: #EAF1F4;
      color: #20313B;
      border: 1px solid #DCE5E9;
      font-size: 9.5px;
      font-weight: 500;
    }
    .tag-green {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 5px;
      background: #FFFFFF;
      color: #25836D;
      border: 1px solid #CBE4DC;
      font-size: 9.5px;
      font-weight: 500;
    }
    .tag-amber {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 5px;
      background: #FFFFFF;
      color: #B77932;
      border: 1px solid #EDD8BC;
      font-size: 9.5px;
      font-weight: 500;
    }
    .status-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 5px;
      background: #E8F4F0;
      color: #25836D;
      border: 1px solid #CBE4DC;
      font-size: 10px;
      font-weight: 600;
    }
    .project-item {
      padding: 8px 0;
      border-bottom: 1px solid #EAF1F4;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .project-item:last-child {
      border-bottom: none;
    }
    .project-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 3px;
    }
    .project-title {
      font-size: 11px;
      font-weight: 700;
      color: #20313B;
    }
    .project-link {
      font-size: 9px;
      color: #176B87;
      text-decoration: none;
      word-break: break-all;
      flex-shrink: 0;
      max-width: 220px;
      text-align: right;
    }
    .bullets {
      margin: 2px 0 0 0;
      padding-left: 16px;
      color: #4A5B65;
      font-size: 10px;
    }
    .bullets li {
      margin-bottom: 2px;
    }
    .gap-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      border: 1px solid #DCE5E9;
      border-radius: 8px;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .gap-box {
      padding: 9px 11px;
    }
    .gap-match {
      background: #F4FAF8;
      border-right: 1px solid #DCE5E9;
    }
    .gap-miss {
      background: #FDF8F1;
    }
    .gap-heading {
      font-size: 10px;
      font-weight: 700;
      margin: 0 0 6px 0;
    }
    .callout {
      padding: 9px 12px;
      border-left: 3px solid #176B87;
      background: #F7F9FA;
      border-radius: 0 6px 6px 0;
      font-size: 10.5px;
      color: #20313B;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .callout-papaya {
      border-left-color: #FFAB80;
    }
    .report-card {
      border: 1px solid #DCE5E9;
      border-radius: 8px;
      padding: 10px 12px;
      background: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
      margin-bottom: 10px;
    }
    .report-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      font-weight: 700;
      margin-bottom: 5px;
    }
    .report-scores {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 9.5px;
      color: #657780;
      margin-bottom: 5px;
    }
    .report-scores strong {
      color: #20313B;
    }
    .q-item {
      padding: 8px 10px;
      border: 1px solid #DCE5E9;
      border-radius: 6px;
      margin-bottom: 6px;
      background: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .q-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9px;
      color: #657780;
      margin-bottom: 3px;
    }
    .q-text {
      font-size: 10.5px;
      color: #20313B;
      font-weight: 500;
      margin: 0;
    }
    .footer-note {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #DCE5E9;
      font-size: 9px;
      color: #91A0A8;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="doc">
    <div class="brand-bar">
      <div>
        <div class="brand-title">Recruitment Copilot — Candidate Evaluation Dossier</div>
        <div class="brand-sub">Requisition: ${escapeHtml(jobTitle)}</div>
      </div>
      <div class="brand-sub">Generated ${escapeHtml(generatedAt)}</div>
    </div>

    <div class="header">
      <div>
        <h1 class="cand-name">
          ${escapeHtml(cand.name || 'Candidate')}
          ${dossierData?.recommendation ? `<span class="rec-pill">${escapeHtml(dossierData.recommendation)}</span>` : ''}
        </h1>
        <p class="meta">
          ${escapeHtml(cand.email || '—')} &middot; ${escapeHtml(cand.phone || 'Phone not provided')}
        </p>
      </div>
      <div class="file-chip">${escapeHtml(cand.resume_path || 'Resume.pdf')}</div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-cell">
        <div class="kpi-label">Compatibility</div>
        <div class="kpi-val" style="color:${Number(dossierData?.match_score || 0) >= 70 ? '#25836D' : '#176B87'}">${escapeHtml(dossierData?.match_score ?? 0)}%</div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, Number(dossierData?.match_score || 0)))}%;background:${Number(dossierData?.match_score || 0) >= 70 ? '#25836D' : '#176B87'}"></div></div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Hiring Score</div>
        <div class="kpi-val">${escapeHtml(dossierData?.hiring_score ?? 0)}/100</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Experience</div>
        <div class="kpi-val-sm">${escapeHtml(cand.experience || 'N/A')}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Status</div>
        <span class="status-pill">${escapeHtml(dossierData?.status || 'Screened')}</span>
      </div>
    </div>

    ${subMetrics.length > 0 ? `<div class="sub-strip">${subMetrics.map((m) => `<span>${m}</span>`).join('')}</div>` : ''}

    ${
      cand.education
        ? `<div class="section">
            <h2 class="section-title">Education</h2>
            <p style="margin:0;font-size:10.5px;color:#20313B;">${escapeHtml(cand.education)}</p>
          </div>`
        : ''
    }

    ${
      skills.length > 0
        ? `<div class="section">
            <h2 class="section-title">Extracted Resume Skills (${skills.length})</h2>
            <div class="tags">${tagsHtml(skills)}</div>
          </div>`
        : ''
    }

    ${
      certifications.length > 0
        ? `<div class="section">
            <h2 class="section-title">Accredited Certifications (${certifications.length})</h2>
            <ul class="bullets">${certifications.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
          </div>`
        : ''
    }

    ${
      projects.length > 0
        ? `<div class="section">
            <h2 class="section-title">Portfolio Projects (${projects.length})</h2>
            ${projects
              .map(
                (p) => `<div class="project-item">
                  <div class="project-head">
                    <span class="project-title">${escapeHtml(p.title)}</span>
                    ${p.link ? `<a class="project-link" href="${escapeHtml(safeUrl(p.link))}">${escapeHtml(p.link)}</a>` : ''}
                  </div>
                  ${
                    p.highlights.length > 0
                      ? `<ul class="bullets">${p.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
                      : ''
                  }
                </div>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="section">
      <h2 class="section-title">Skill Gap Analysis</h2>
      <div class="gap-grid">
        <div class="gap-box gap-match">
          <div class="gap-heading" style="color:#25836D;">Matched Required Skills (${matchedSkills.length})</div>
          ${
            matchedSkills.length > 0
              ? `<div class="tags">${tagsHtml(matchedSkills, 'tag-green')}</div>`
              : `<span class="meta">No direct required skill matches.</span>`
          }
        </div>
        <div class="gap-box gap-miss">
          <div class="gap-heading" style="color:#B77932;">Missing Competencies (${missingSkills.length})</div>
          ${
            missingSkills.length > 0
              ? `<div class="tags">${tagsHtml(missingSkills, 'tag-amber')}</div>`
              : `<span style="color:#25836D;font-weight:600;font-size:10px;">100% Skill Coverage — no gaps identified.</span>`
          }
        </div>
      </div>
    </div>

    ${
      dossierData?.recommendation_notes
        ? `<div class="section">
            <h2 class="section-title">Evaluation Summary &amp; Upskilling Notes</h2>
            <div class="callout">${escapeHtml(dossierData.recommendation_notes)}</div>
          </div>`
        : ''
    }

    ${
      officialAssessment
        ? `<div class="section">
            <h2 class="section-title">Official Assessment Result</h2>
            <div class="callout callout-papaya">
              <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:3px;">
                <span>${escapeHtml(officialAssessment.title || 'Official Assessment')}</span>
                <span style="color:#176B87;">${escapeHtml(officialAssessment.overall_score ?? '—')}%</span>
              </div>
              <div>${escapeHtml(officialAssessment.summary || '')}</div>
            </div>
          </div>`
        : ''
    }

    ${
      interviewReport
        ? `<div class="section">
            <h2 class="section-title">Latest AI Interview Report</h2>
            <div class="report-card">
              <div class="report-head">
                <span>${escapeHtml(interviewReport.readiness_level || interviewReport.status || 'Completed')} &middot; ${escapeHtml(interviewReport.hiring_recommendation || '')}</span>
                <span style="color:#176B87;">${escapeHtml(interviewReport.overall_score ?? '—')}/100</span>
              </div>
              <div class="report-scores">
                <span>Technical: <strong>${escapeHtml(interviewReport.technical_score ?? '—')}%</strong></span>
                <span>Communication: <strong>${escapeHtml(interviewReport.communication_score ?? '—')}%</strong></span>
                <span>Problem Solving: <strong>${escapeHtml(interviewReport.problem_solving_score ?? '—')}%</strong></span>
                <span>Answered: <strong>${escapeHtml(interviewReport.answered_questions ?? 0)}/${escapeHtml(interviewReport.total_questions ?? 0)}</strong></span>
              </div>
              ${interviewReport.report_summary ? `<p style="margin:0 0 5px 0;font-size:10px;color:#4A5B65;">${escapeHtml(interviewReport.report_summary)}</p>` : ''}
              ${
                Array.isArray(interviewReport.strengths) && interviewReport.strengths.length > 0
                  ? `<div style="font-size:9.5px;margin-top:3px;"><strong style="color:#25836D;">Strengths:</strong> ${escapeHtml(interviewReport.strengths.join(' • '))}</div>`
                  : ''
              }
              ${
                Array.isArray(interviewReport.improvement_areas) && interviewReport.improvement_areas.length > 0
                  ? `<div style="font-size:9.5px;margin-top:3px;"><strong style="color:#B77932;">Focus Areas:</strong> ${escapeHtml(interviewReport.improvement_areas.join(' • '))}</div>`
                  : ''
              }
            </div>
          </div>`
        : ''
    }

    ${
      voiceReport
        ? `<div class="section">
            <h2 class="section-title">Latest Voice Screening Report</h2>
            <div class="report-card">
              <div class="report-head">
                <span>${escapeHtml(voiceReport.readiness_level || voiceReport.status || 'Completed')}</span>
                <span style="color:#176B87;">${escapeHtml(voiceReport.overall_score ?? '—')}/100</span>
              </div>
              <div class="report-scores">
                <span>Technical: <strong>${escapeHtml(voiceReport.technical_knowledge_score ?? '—')}%</strong></span>
                <span>Communication: <strong>${escapeHtml(voiceReport.communication_skill_score ?? '—')}%</strong></span>
                <span>Confidence: <strong>${escapeHtml(voiceReport.confidence_score ?? '—')}%</strong></span>
                <span>Avg Pace: <strong>${escapeHtml(voiceReport.avg_wpm ?? '—')} WPM</strong></span>
                <span>Fillers: <strong>${escapeHtml(voiceReport.total_filler_words ?? 0)}</strong></span>
              </div>
              ${voiceReport.summary ? `<p style="margin:0;font-size:10px;color:#4A5B65;">${escapeHtml(voiceReport.summary)}</p>` : ''}
            </div>
          </div>`
        : ''
    }

    ${
      questions.length > 0
        ? `<div class="section">
            <h2 class="section-title">Role-Specific Interview Questions (${questions.length})</h2>
            ${questions
              .map(
                (q, idx) => `<div class="q-item">
                  <div class="q-meta">
                    <span><strong>Q${idx + 1}</strong> &middot; ${escapeHtml(q.category || 'Technical')} &middot; ${escapeHtml(q.difficulty_level || '')}</span>
                    <span>${escapeHtml(q.response_time || '')}</span>
                  </div>
                  <p class="q-text">${escapeHtml(q.question_text || '')}</p>
                </div>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="footer-note">
      <span>Recruitment Copilot &mdash; Structured Candidate Evaluation</span>
      <span>${escapeHtml(cand.name || '')} &middot; ${escapeHtml(jobTitle)}</span>
    </div>
  </div>
</body>
</html>`;
}

export function exportDossierPdf(dossierData, jobTitleFallback = '') {
  if (!dossierData || typeof document === 'undefined') return;

  const html = buildDossierHtml(dossierData, jobTitleFallback);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  try {
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow.onafterprint = cleanup;
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch {
        cleanup();
      }
      // Fallback cleanup in case onafterprint doesn't fire in some browsers
      setTimeout(cleanup, 60000);
    };

    if (iframe.contentWindow.document.readyState === 'complete') {
      setTimeout(triggerPrint, 120);
    } else {
      iframe.onload = () => setTimeout(triggerPrint, 120);
    }
  } catch {
    cleanup();
  }
}
