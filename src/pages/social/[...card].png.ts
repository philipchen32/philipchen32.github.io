import { readFile } from 'node:fs/promises';
import type { APIRoute, GetStaticPaths } from 'astro';
import satori from 'satori';
import sharp from 'sharp';
import { pageMeta } from '../../lib/page-meta';
import { getWriting } from '../../lib/writing';
import { site } from '../../site.mjs';

type Card = { title: string; description: string; label: string };

export const getStaticPaths: GetStaticPaths = async () => [
  ...Object.entries(pageMeta).map(([card, props]) => ({ params: { card }, props })),
  ...(await getWriting(false)).map(({ id, data }) => ({
    params: { card: `post/${id}` },
    props: { title: data.title, description: data.description, label: `${site.name} · ${data.type}` },
  })),
];

const fonts = Promise.all([
  readFile(new URL(import.meta.resolve('@fontsource/inter/files/inter-latin-700-normal.woff'))),
  readFile(new URL(import.meta.resolve('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff'))),
]);

function shorten(value: string, limit: number) {
  if (value.length <= limit) return value;
  const end = value.lastIndexOf(' ', limit - 1);
  return value.slice(0, end > 0 ? end : limit - 1) + '…';
}

export const GET: APIRoute = async ({ props }) => {
  const { title, description, label } = props as Card;
  const [inter, mono] = await fonts;
  const svg = await satori({
    type: 'div',
    props: {
      style: {
        width: 1200, height: 630, display: 'flex', flexDirection: 'column',
        justifyContent: 'space-between', alignItems: 'flex-start', position: 'relative',
        padding: '64px 84px', boxSizing: 'border-box', fontFamily: 'Inter', color: '#182320', background: '#faf9f6',
      },
      children: [
        { type: 'div', props: { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: 1032 }, children: [
          { type: 'div', props: { style: {
            width: 56, height: 4, borderRadius: 2, marginBottom: 24,
            background: '#1c566e',
          } } },
          { type: 'div', props: { style: {
            color: '#5a6662', fontFamily: 'IBM Plex Mono', fontSize: 22, letterSpacing: 0.4,
            marginBottom: 20,
          }, children: label } },
          { type: 'div', props: { style: {
            fontSize: title.length > 58 ? 54 : 68, fontWeight: 700, lineHeight: 1.12,
            letterSpacing: -1.8, width: 1020, color: '#182320',
          }, children: shorten(title, 110) } },
          { type: 'div', props: { style: {
            color: '#46524e', fontFamily: 'IBM Plex Mono', fontSize: 22, marginTop: 24,
            lineHeight: 1.5, width: 920,
          }, children: shorten(description, 175) } },
        ] } },
        { type: 'div', props: { style: {
          color: '#717d79', fontFamily: 'IBM Plex Mono', fontSize: 20, letterSpacing: 0.3,
        }, children: 'philipychen.com' } },
      ],
    },
  }, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Inter', data: inter, weight: 700 },
      { name: 'IBM Plex Mono', data: mono, weight: 400 },
    ],
  });
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
