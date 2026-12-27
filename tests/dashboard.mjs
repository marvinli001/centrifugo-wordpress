import {chromium} from 'playwright-core'
const browser = await chromium.launch({channel:'chrome',args:['--no-sandbox']})
const site=process.env.WP_ORIGIN
try{
 for (const mode of ['immediate','settled','immediate','settled']) {
  for (const name of ['moderator','member']) {
   const page=await browser.newPage({viewport:name==='member'?{width:390,height:844}:{width:1180,height:980}})
   page.setDefaultTimeout(15000)
   const log=(...args)=>console.log('Dashboard',process.argv[2],name,mode,...args)
   page.on('pageerror',e=>log('exception',e.stack?.replace(/\?[^ )]+/g,'')||e.message))
   page.on('requestfailed',r=>{if(r.resourceType()==='script')log('failed',new URL(r.url()).pathname,r.failure()?.errorText)})
   await page.goto(site+'/wp-login.php')
   await page.fill('#user_login',name)
   await page.fill('#user_pass',process.env.TEST_PASSWORD)
   await Promise.all([page.waitForURL('**/wp-admin/**'),page.click('#wp-submit')])
   if(mode==='settled')await page.waitForTimeout(1500)
   log('assets',await page.evaluate(()=>({ready:document.readyState,plugin:performance.getEntriesByType('resource').filter(x=>x.name.includes('/centrifugo-wordpress/')).length,version:document.querySelector('#footer-upgrade')?.textContent?.trim()})))
   await page.goto(site+'/')
   await page.waitForTimeout(300)
   await page.close()
  }
 }
}finally{await browser.close()}
