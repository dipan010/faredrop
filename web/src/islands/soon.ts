// Phase 2 has no accounts. Anything that needs one says so plainly instead
// of pretending to save (plan, phase 2, step 4). Copy: gap G54.
export const SOON = {
  save: 'Saving deals needs an account. Sign-in is coming soon.',
  contact: 'Sending from this form is coming soon. Please email us instead.',
  download: 'Downloads need an account. Sign-in is coming soon.',
} as const;
