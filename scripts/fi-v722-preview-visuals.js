/* Preview-only: visualize existing rendered, validated summaries; never generate financial values. */
(() => {
  'use strict';
  const percent = value => {
    const match = /^([0-9]+(?:\.[0-9]+)?)%$/.exec(value);
    return match ? Number(match[1]) : NaN;
  };
  function structure() {
    const root = document.getElementById('ovStructure');
    const stack = root?.querySelector('.ov-stack');
    if (!stack || stack.dataset.fiPreviewChart) return;
    const parts = [...stack.children];
    const values = parts.map(el => percent(el.style.width));
    if (values.length !== 2 || values.some(v => !Number.isFinite(v) || v < 0 || v > 100) || Math.abs(values[0]+values[1]-100)>0.001) return;
    stack.style.setProperty('--fi-preview-liabilities', values[0]+'%');
    const total = root.querySelector('.ov-structure > div[style*="font-size"]')?.textContent?.trim();
    const unit = root.querySelector('.ov-structure > small')?.textContent?.split(' · ')[1]?.trim();
    const center = document.createElement('div');
    center.className = 'fi-preview-donut-center';
    const append = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      center.append(el);
    };
    // Respect the existing currency and display scale; retain the original total for long/missing values.
    if (total && total !== '—' && unit && unit !== '통화 미확인' && (total + unit).length <= 16) {
      append('small', '총자산');
      append('strong', total + ' ' + unit);
      stack.dataset.fiPreviewCenterTotal = 'true';
      stack.setAttribute('aria-label', (stack.getAttribute('aria-label') || '') + ' · 총자산 ' + total + ' ' + unit);
    }
    append('small', '자본 ' + values[1].toFixed(1) + '%');
    stack.append(center);
    stack.dataset.fiPreviewChart = 'donut';
  }
  function audit() {
    const root = document.getElementById('arSummary');
    if (!root) return;
    const cards = [...root.children].filter(el => el.tagName === 'DIV');
    if (cards.length !== 3) return;
    const labels = ['검토 신호','기준 미해당','계산 불가'];
    const values = cards.map((el,i) => {
      if (el.querySelector('small')?.textContent.trim() !== labels[i]) return NaN;
      const match = /^(\d+)건$/.exec(el.querySelector('strong')?.textContent.trim() || '');
      return match ? Number(match[1]) : NaN;
    });
    if (values.some(v => !Number.isSafeInteger(v) || v < 0)) return;
    const total = values.reduce((a,b)=>a+b,0);
    if (!total) return;
    cards.forEach((el,i) => {
      el.style.setProperty('--fi-preview-share', (values[i]/total*100)+'%');
      el.dataset.fiPreviewAudit = ['review','clear','missing'][i];
    });
  }
  function observe(id, fn) {
    const root = document.getElementById(id);
    if (!root) return;
    fn();
    new MutationObserver(fn).observe(root,{childList:true,subtree:true,characterData:true});
  }
  observe('ovStructure',structure);
  observe('arSummary',audit);
})();
