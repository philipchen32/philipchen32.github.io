export interface Talk {
  title: string;
  event: string;
  year: number;
  description: string;
  links?: { label: string; url: string }[];
}

export const work: Talk[] = [
  {
    title: 'Hierarchical Multimodal Search for Data Curation in Milvus 3.0',
    event: 'ODSC West',
    year: 2026,
    description: 'Compared scene-level, object-level, and combined multimodal search on driving footage.',
  },
];
