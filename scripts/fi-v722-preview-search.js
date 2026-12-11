/* Local design preview only. Preserve DART/SEC forms, input IDs and handlers. */
(() => {
  function mount() {
    const host = document.getElementById('companyPanel');
    const domestic = document.getElementById('query');
    if (!host || !domestic || host.dataset.fiPreviewMarket || !window.fi70Sec?.mountPanel) return;
    const sec = window.fi70Sec.mountPanel();
    const overseas = sec?.querySelector('#fi70SecQuery');
    if (!sec || !overseas) return;
    const switcher = document.createElement('div');
    switcher.className = 'fi-preview-market-switch';
    switcher.setAttribute('role','group');
    switcher.setAttribute('aria-label','기업 검색 시장');
    const name = document.createElement('strong');
    name.textContent = '기업 검색 · 공시 조회';
    const buttons = document.createElement('div');
    buttons.className = 'fi-preview-market-options';
    switcher.append(name,buttons);
    const choices = [['kr','국내 · DART',domestic],['us','미국 · SEC',overseas]];
    function select(key, focus = false) {
      host.dataset.fiPreviewMarket = key;
      for (const button of buttons.children) button.setAttribute('aria-pressed',String(button.dataset.market === key));
      if (focus) choices.find(c => c[0] === key)?.[2].focus();
    }
    for (const [key,label] of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.market = key;
      button.textContent = label;
      button.addEventListener('click',() => select(key,true));
      buttons.append(button);
    }
    host.prepend(switcher);
    host.append(sec);
    // The original commands still open the company panel; only redirect focus for SEC.
    function focusActive() {
      if (host.dataset.fiPreviewMarket === 'us' && !host.hidden) {
        overseas.focus();
        overseas.select();
      }
    }
    document.getElementById('fi622CmdSearch')?.addEventListener('click', focusActive);
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') focusActive();
    });
    select('kr');
  }
  if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', mount, {once:true});
  } else mount();
})();
