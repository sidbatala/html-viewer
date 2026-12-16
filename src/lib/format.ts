import { fileKind } from './path';

export interface FormatOptions {
  tabWidth: number;
  useTabs: boolean;
}

/** Formats source with Prettier (loaded on demand). Throws a readable Error on failure. */
export async function formatSource(path: string, text: string, opts: FormatOptions): Promise<string> {
  const kind = fileKind(path);
  const parserName: Record<string, string> = { html: 'html', svg: 'html', css: 'css', js: 'babel', json: 'json', markdown: 'markdown' };
  const parser = parserName[kind];
  if (!parser) throw new Error('Formatting is not available for this file type.');

  const prettier = await import('prettier/standalone');
  const plugins: unknown[] = [];
  if (parser === 'html') plugins.push(await import('prettier/plugins/html'));
  if (parser === 'css') plugins.push(await import('prettier/plugins/postcss'));
  if (parser === 'babel') {
    plugins.push(await import('prettier/plugins/babel'));
    plugins.push(await import('prettier/plugins/estree'));
  }
  if (parser === 'json') {
    plugins.push(await import('prettier/plugins/babel'));
    plugins.push(await import('prettier/plugins/estree'));
  }
  if (parser === 'markdown') plugins.push(await import('prettier/plugins/markdown'));

  try {
    return await prettier.format(text, {
      parser: parser as never,
      plugins: plugins as never[],
      tabWidth: opts.tabWidth,
      useTabs: opts.useTabs,
      printWidth: 100,
    });
  } catch (e) {
    const msg = (e as Error).message?.split('\n')[0] ?? 'Unknown error';
    throw new Error(`Could not format this file: ${msg}`);
  }
}

/** Removes comments and collapses whitespace outside raw-text blocks. */
export function minifyHtml(html: string): string {
  const parts = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<pre[\s\S]*?<\/pre>|<textarea[\s\S]*?<\/textarea>)/i);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part.replace(/<!--(?!\[if)[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/>\s+</g, '> <');
    })
    .join('')
    .trim();
}

export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>+~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

/** Minifies a source file for export. Non-minifiable files are returned unchanged. */
export async function minifySource(path: string, text: string): Promise<string> {
  const kind = fileKind(path);
  if (kind === 'html') return minifyHtml(text);
  if (kind === 'css') return minifyCss(text);
  if (kind === 'js') {
    const { minify } = await import('terser');
    const result = await minify(text, { compress: true, mangle: { toplevel: false } });
    if (!result.code) throw new Error('Minification produced no output.');
    return result.code;
  }
  return text;
}
