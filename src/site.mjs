export const site = {
  name: 'Philip Chen',
  bio: 'I’m a developer advocate at Zilliz and work with the open-source Milvus community.',
  description: 'Writing and technical notes on databases, distributed systems, storage, performance, search and AI infrastructure.',
  // GitHub Pages supplies SITE_URL. Other hosts can set it or replace the local fallback.
  url: process.env.SITE_URL || 'https://example.com',
  social: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/philipchen32/' },
    { label: 'X', url: 'https://x.com/philipchen300' },
  ],
  email: '',
  newsletterUrl: '',
  cloudflareAnalyticsToken: process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN || '',
  googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION || '',
  // Set both values to opt in to a provider such as Plausible.
  analytics: { scriptUrl: '', domain: '' },
};
