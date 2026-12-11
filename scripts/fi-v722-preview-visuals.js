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
    stack.dataset.fiPreviewChart = 'donut';
    // Existing aria-label and legend remain the accessible source.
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
