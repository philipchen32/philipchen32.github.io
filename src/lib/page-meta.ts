import { site } from '../site.mjs';

export const pageMeta = {
  default: { title: site.name, description: site.description, label: 'Search & distributed systems' },
  writing: {
    title: 'Writing',
    description: 'Writing on search, storage, and distributed systems.',
    label: site.name,
  },
  about: { title: 'About', description: `${site.bio} ${site.affiliation}`, label: site.name },
};
