import App from '../App'
import {origin,meta,pages} from './site'
export const metadata=meta('/')
export default function Home(){
 const schema={'@context':'https://schema.org','@type':'WebApplication',name:'HTML Viewer',url:origin+'/',description:pages['/'].description,applicationCategory:'DeveloperApplication',operatingSystem:'Any',browserRequirements:'JavaScript enabled',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},featureList:['Live HTML preview','Responsive device previews','ZIP import and export','Local project storage']}
 return <main id="root">
 <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema)}}/>
 <h1 className="sr-only">HTML Viewer – Online HTML, CSS and JavaScript editor</h1>
 <a className="skip-guide" href="/guide">How to edit and preview HTML</a>
 <noscript>Enable JavaScript to run the editor. <a href="/guide">Read the HTML Viewer guide</a></noscript>
 <App/></main>
}
