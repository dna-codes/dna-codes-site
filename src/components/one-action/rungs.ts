/** The recorded page, with the name of its part on each piece that rides a rung. */
export const onRungs = (html: string, title = 'Action') => {
  const fields = ['Order', 'Amount', 'Reason'];
  return html
    .replace('data-ui-page-view-title=""', `$& data-rung="${title}"`)
    .replaceAll('data-ui-page-view-field=""', (found) => `${found} data-rung="${fields.shift()}"`)
    .replace('data-ui-page-view-acts=""', '$& data-row')
    .replace('data-ui-notice=""', '$& data-rung="Rule"');
};
