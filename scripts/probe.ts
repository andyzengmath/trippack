/**
 * Checks that run inside the page (via page.evaluate); each returned string is one failure.
 * It is serialized into the browser, so it must not reference anything outside its own body.
 */
export function probe(): string[] {
  const failures: string[] = [];
  const doc = document.documentElement;
  // clientWidth is the layout viewport; mobile emulation zooms out on overflow, which inflates innerWidth.
  if (doc.scrollWidth > doc.clientWidth) failures.push(`横向溢出：scrollWidth ${doc.scrollWidth} > ${doc.clientWidth}`);

  const describe = (el: Element) => {
    const text = (el.getAttribute('aria-label') ?? (el as HTMLElement).innerText ?? '').trim().slice(0, 24);
    return `<${el.tagName.toLowerCase()}>「${text}」`;
  };
  const targets = document.querySelectorAll('button, a[href], [role=checkbox], [role=switch], input, select, textarea');
  for (const el of Array.from(targets)) {
    if (el.closest('[aria-hidden="true"], [data-probe-skip]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    if (r.width < 44 || r.height < 44) failures.push(`点按区域不到 44×44：${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }

  const emoji = document.body.innerText.match(/\p{Extended_Pictographic}/u);
  if (emoji) failures.push(`页面里有 emoji：${emoji[0]}`);

  for (const el of Array.from(document.querySelectorAll('button, a[href], [role=button]'))) {
    if (el.closest('[aria-hidden="true"]')) continue;
    const hasText = ((el as HTMLElement).innerText ?? '').trim().length > 0;
    if (!hasText && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) {
      failures.push(`只有图标的按钮没有 aria-label：${el.outerHTML.slice(0, 100)}`);
    }
  }
  // Exactly one h1 and no skipped heading levels (h1 → h3 without an h2). A modal hides the page, so its
  // own title (h2) is all a screen reader sees; skip the check then.
  if (!document.querySelector('[role="dialog"]')) {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter((h) => !h.closest('[aria-hidden="true"]'));
    const h1s = headings.filter((h) => h.tagName === 'H1').length;
    if (h1s !== 1) failures.push(`页面有 ${h1s} 个 h1`);
    let level = 0;
    for (const h of headings) {
      const next = Number(h.tagName[1]);
      if (next > level + 1) failures.push(`标题跳级：h${level} 之后是 h${next}「${(h.textContent ?? '').trim().slice(0, 16)}」`);
      level = next;
    }
  }

  // Every form control has an accessible name.
  for (const el of Array.from(document.querySelectorAll('input:not([type=hidden]), select, textarea'))) {
    if (el.closest('[aria-hidden="true"]')) continue;
    const named = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('label');
    if (!named) failures.push(`表单控件没有标签：${el.outerHTML.slice(0, 100)}`);
  }

  // Icons are either hidden from assistive tech or named.
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (svg.closest('[aria-hidden="true"]') || svg.getAttribute('role') === 'img') continue;
    failures.push(`图标没有 aria-hidden：${svg.outerHTML.slice(0, 80)}`);
  }

  // Side-by-side targets keep at least 8px apart.
  const rects = Array.from(document.querySelectorAll('button, a[href], [role=checkbox], [role=switch], input, select, textarea'))
    .filter((el) => !el.closest('[aria-hidden="true"], [data-probe-skip]'))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.height > 0);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const overlapY = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (overlapY < Math.min(a.r.height, b.r.height) / 2) continue;
      const gap = Math.max(a.r.left, b.r.left) - Math.min(a.r.right, b.r.right);
      if (gap >= 0 && gap < 8) failures.push(`并排的点按目标间距不到 8px：${describe(a.el)} 和 ${describe(b.el)} 相距 ${Math.round(gap)}px`);
    }
  }
  return failures;
}
