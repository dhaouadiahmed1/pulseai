export interface InstallGuide {
  /** Plain-text excerpt from the repo README install section, if found. */
  excerpt: string | null;
  /** Generic safe steps used when the README has no install section. */
  fallbackSteps: string[];
  releasesUrl: string;
  readmeUrl: string;
}

const cache = new Map<string, InstallGuide>();

const INSTALL_HEADING =
  /^#{1,4}\s+.*(install|installation|getting started|flash|setup|download|how to use)/i;

/** Extract the first install-like section from a README (markdown). */
export function extractInstallSection(markdown: string): string | null {
  const lines = markdown.split('\n');
  let start = -1;
  let startLevel = 0;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,4})\s+/);
    if (match && INSTALL_HEADING.test(lines[i])) {
      start = i + 1;
      startLevel = match[1].length;
      break;
    }
  }
  if (start === -1) return null;
  const collected: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const heading = lines[i].match(/^(#{1,4})\s+/);
    if (heading && heading[1].length <= startLevel) break;
    collected.push(lines[i]);
    if (collected.join('\n').length > 1600) break;
  }
  const cleaned = collected
    .join('\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links keep text
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length >= 40 ? cleaned.slice(0, 1400) : null;
}

export function genericInstallSteps(topics: string[]): string[] {
  if (topics.includes('custom-rom')) {
    return [
      'Check your exact phone model is in the supported devices list — never flash a build for another model.',
      'Back up everything: unlocking the bootloader wipes the phone.',
      'Unlock the bootloader (developer options + OEM unlock, then fastboot).',
      'Flash the custom recovery or boot the ROM image as the project instructs.',
      'Install the ROM zip from recovery, format data on first install, then reboot.',
    ];
  }
  return [
    'Download the image/ISO from the project Releases page and verify its checksum if one is published.',
    'Back up your data first — installing an OS can erase the disk or card.',
    'Write the image to a USB stick or SD card (e.g. with Rufus or balenaEtcher), or try it in a virtual machine first.',
    'Boot from the USB/card (boot menu key at startup) and follow the installer.',
    'Keep your old system until you are sure the new one boots and your hardware works.',
  ];
}

export async function fetchInstallGuide(
  fullName: string,
  topics: string[]
): Promise<InstallGuide> {
  const cached = cache.get(fullName);
  if (cached) return cached;
  const guide: InstallGuide = {
    excerpt: null,
    fallbackSteps: genericInstallSteps(topics),
    releasesUrl: `https://github.com/${fullName}/releases`,
    readmeUrl: `https://github.com/${fullName}#readme`,
  };
  try {
    const response = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
      headers: { Accept: 'application/vnd.github.raw+json' },
    });
    if (response.ok) {
      guide.excerpt = extractInstallSection(await response.text());
    }
  } catch {
    // Offline or rate-limited: generic steps still show.
  }
  cache.set(fullName, guide);
  return guide;
}
