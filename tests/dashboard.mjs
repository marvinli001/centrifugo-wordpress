import {chromium} from 'playwright-core'
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox']})
const site=process.env.WP_ORIGIN
try{
 for(const phase of ['early','ready']) {
  const page=await browser.newPage()
  page.on('pageerror',err=>console.log('PROFILE',process.argv[2],phase,err.stack))
  page.on('console',msg=>{if(msg.text().startsWith('PROFILE')) console.log(msg.text())})
  await page.addInitScript(({phase})=>{
    if(location.pathname!='/wp-admin/profile.php')return
    document.addEventListener('DOMContentLoaded',()=>{
      const probe=()=>{
        console.log('PROFILE '+phase+' form='+!!document.querySelector('#your-profile')+' chat assets='+performance.getEntriesByType('resource').filter(x=>x.name.includes('/centrifugo-wordpress/')).length)
        window.dispatchEvent(new Event('beforeunload'))
        window.probeComplete=true
      }
      if(phase==='early')probe()
      else window.jQuery(probe)
    })
  },{phase})
  await page.goto(site+'/wp-login.php')
  await page.fill('#user_login','member')
  await page.fill('#user_pass',process.env.TEST_PASSWORD)
  await Promise.all([page.waitForURL('**/wp-admin/profile.php'),page.click('#wp-submit')])
  await page.waitForFunction(()=>window.probeComplete,null,{timeout:10000})
  await page.close()
 }
}finally{await browser.close()}
