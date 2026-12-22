/** After a failed submit, move focus to the first field marked invalid (once React has rendered it). */
export function focusFirstInvalid(root: ParentNode = document): void {
  requestAnimationFrame(() => root.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
