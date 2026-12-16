import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '../index.css'
import {origin} from './site'
export const metadata = {
 metadataBase:new URL(origin), applicationName:'HTML Viewer',
 manifest:'/manifest.webmanifest',icons:{icon:'/icon-48.png',apple:'/icon-180.png'},
 robots:{index:true,follow:true,googleBot:{'max-image-preview':'large' as const}}
}
export const viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#4F46E5'}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="en" suppressHydrationWarning><body>
 <script dangerouslySetInnerHTML={{__html:`try{const m=JSON.parse(localStorage.getItem('hv:settings')||'{}').theme||'auto',h=new Date().getHours();document.documentElement.dataset.theme=(m==='dark'||(m==='auto'&&(h<6||h>=18))||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))?'dark':'light'}catch{}`}}/>
 {children}</body></html>
}
