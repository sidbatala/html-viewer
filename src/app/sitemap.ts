import {origin,pages} from './site'
export default function sitemap(){return Object.keys(pages).map(path=>({url:origin+path}))}
