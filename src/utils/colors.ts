import type { SourceId } from '../types';

export interface SourceStyle {
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  dotColor: string;
}

export const SOURCE_STYLES: Record<SourceId, SourceStyle> = {
  techcrunch: {
    label: 'TechCrunch',
    badgeBg: 'bg-[#0A9E01]/15',
    badgeText: 'text-[#4ADE80]',
    badgeBorder: 'border-[#0A9E01]/35',
    dotColor: '#22C55E',
  },
  verge: {
    label: 'The Verge',
    badgeBg: 'bg-[#A855F7]/15',
    badgeText: 'text-[#C084FC]',
    badgeBorder: 'border-[#A855F7]/35',
    dotColor: '#A855F7',
  },
  venturebeat: {
    label: 'VentureBeat',
    badgeBg: 'bg-[#EF4444]/15',
    badgeText: 'text-[#F87171]',
    badgeBorder: 'border-[#EF4444]/35',
    dotColor: '#EF4444',
  },
  hackernews: {
    label: 'Hacker News',
    badgeBg: 'bg-[#FF6600]/15',
    badgeText: 'text-[#FB923C]',
    badgeBorder: 'border-[#FF6600]/35',
    dotColor: '#FF6600',
  },
  devto: {
    label: 'DEV.to',
    badgeBg: 'bg-[#E2E8F0]/12',
    badgeText: 'text-[#E2E8F0]',
    badgeBorder: 'border-[#E2E8F0]/28',
    dotColor: '#E2E8F0',
  },
  mastodon: {
    label: 'Mastodon',
    badgeBg: 'bg-[#6364FF]/15',
    badgeText: 'text-[#A5B4FC]',
    badgeBorder: 'border-[#6364FF]/35',
    dotColor: '#818CF8',
  },
  youtube: {
    label: 'YouTube',
    badgeBg: 'bg-[#FF0000]/15',
    badgeText: 'text-[#F87171]',
    badgeBorder: 'border-[#FF0000]/35',
    dotColor: '#FF0000',
  },
  github: {
    label: 'GitHub',
    badgeBg: 'bg-[#F0F6FC]/12',
    badgeText: 'text-[#F0F6FC]',
    badgeBorder: 'border-[#F0F6FC]/25',
    dotColor: '#F0F6FC',
  },
};

export const LANGUAGE_COLORS: Record<string, string> = {
  Kotlin: '#A97BFF',
  Java: '#B07219',
  TypeScript: '#3178C6',
  JavaScript: '#F1E05A',
  Python: '#3572A5',
  Rust: '#DEA584',
  Go: '#00ADD8',
  'C++': '#F34B7D',
  C: '#555555',
  'C#': '#178600',
  Swift: '#F05138',
  Dart: '#00B4AB',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Shell: '#89E051',
  HTML: '#E34C26',
  CSS: '#563D7C',
  Vue: '#41B883',
  Svelte: '#FF3E00',
  Zig: '#EC915C',
  Lua: '#000080',
  Elixir: '#6E4A7E',
  Scala: '#C22D40',
  R: '#198CE7',
  'Objective-C': '#438EFF',
  Jupyter: '#DA5B0B',
  'Jupyter Notebook': '#DA5B0B',
  Astro: '#FF5A03',
  MDX: '#FCB32C',
  Gradle: '#02303A',
};

export function getLanguageColor(language?: string): string {
  if (!language) return '#94A3B8';
  return LANGUAGE_COLORS[language] ?? '#94A3B8';
}
