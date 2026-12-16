import {FAQ} from '../../lib/faq'
import {meta,origin} from '../site'
export const metadata=meta('/guide')
export default function Guide(){
 const schema={'@context':'https://schema.org','@type':'FAQPage',url:origin+'/guide',mainEntity:FAQ.map(({q,a})=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))}
 return <main className="reading"><article>
 <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema)}}/>
 <a href="/">← Open HTML Viewer</a>
 <h1>How to preview HTML online</h1>
 <p>Open <strong>index.html</strong>, paste your markup and press <strong>Run</strong>. On a phone, tap <strong>Preview</strong> to see the result. Auto Run updates the preview as you edit.</p>
 <h2>Try a working example</h2>
 <p>Start a new project to keep your current work intact. Replace the contents of index.html with this example, then click the button in the preview.</p>
 <pre><code>{`<!doctype html>
<html lang="en">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Button demo</title>
<style>button { color: indigo; padding: 1rem; }</style>
<button>Click me</button>
<script>
  const button = document.querySelector('button');
  button.onclick = () => button.textContent = 'It works!';
</script>
</html>`}</code></pre>
 <h2>Why is my page missing styles or images?</h2>
 <p>Import the whole folder or ZIP so the preview can find linked files. If your page is <code>pages/about.html</code> and the image is <code>assets/photo.webp</code>, use <code>../assets/photo.webp</code>. The first two dots move up one folder. Match the filename and capitalization exactly.</p>
 <p>For a script that runs before the page loads, add <code>defer</code> to the external script tag or place it just before the closing body tag. Open Console to check for errors.</p>
 <h2>Frequently asked questions</h2>
 {FAQ.map(({q,a})=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
 <footer><a href="/">Open the editor</a> · <a href="mailto:sidbatala@gmail.com?subject=HTML%20Viewer%20feedback">Send feedback</a></footer>
 </article></main>
}
