export const origin = new URL(process.env.SITE_URL || "https://htmlviwer.pw").origin
export const pages = {
  "/": {title:"HTML Viewer – Free Online HTML Editor with Live Preview", description:"Edit HTML, CSS and JavaScript side by side with a live preview. Import a ZIP, test mobile layouts and download your project. No account required."},
  "/guide": {title:"How to Preview HTML, Link CSS and Export a ZIP | HTML Viewer", description:"Try a working HTML example, connect local CSS and JavaScript, check responsive layouts and troubleshoot missing images in HTML Viewer."}
}
export function meta(path:keyof typeof pages){
 const info=pages[path]
 return {...info,alternates:{canonical:origin+path},
 openGraph:{...info,url:origin+path,type:'website',siteName:'HTML Viewer',images:[{url:origin+'/share.png',width:1200,height:630,alt:'HTML Viewer'}]},
 twitter:{...info,card:'summary_large_image' as const,images:[origin+'/share.png']}}
}
