export const site = {
  name: 'Philip Chen',
  bio: 'My name is Philip Chen. I write about performance, storage, and distributed systems for search.',
  affiliation: 'I work on vector search at Zilliz, the company behind Milvus. Before that, I worked on infrastructure performance at Meta, factory software at First Resonance, and search consulting. All opinions are my own.',
  description: 'Notes and mental models on search, storage, and distributed systems performance.',
  // GitHub Pages supplies SITE_URL. Local fallback uses the canonical production origin.
  url: process.env.SITE_URL || 'https://philipychen.com',
  social: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/philipchen32/' },
    { label: 'X', url: 'https://x.com/philipchen300' },
    { label: 'GitHub', url: 'https://github.com/philipchen32' },
  ],
  email: 'philip.chen@zilliz.com',
  newsletterUrl: '',
  cloudflareAnalyticsToken: process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN || '',
  googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION || '',
  // Set both values to opt in to a provider such as Plausible.
  analytics: { scriptUrl: '', domain: '' },
};
