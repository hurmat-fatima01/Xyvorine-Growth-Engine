export const OPERATION_LABELS = {
  analysis: 'Analysis',
  chat: 'Assistant',
  fit: 'Fit check',
  plan: 'Action plan',
  embedding: 'Listing embeddings',
  search: 'Search queries',
}

export const operationLabel = (operation) => OPERATION_LABELS[operation] ?? operation

export const SOURCE_LABELS = { grants_gov: 'Grants.gov', sam_gov: 'SAM.gov' }
