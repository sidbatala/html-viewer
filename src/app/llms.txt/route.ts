import {origin,pages} from '../site'
export const dynamic='force-static'
export function GET(){return new Response('# HTML Viewer\n\n> Free browser-based HTML, CSS and JavaScript editor. Projects are stored locally in IndexedDB.\n\n## Pages\n'+Object.entries(pages).map(([path,p])=>'- ['+p.title+']('+origin+path+'): '+p.description).join('\n')+'\n')}
