// Thanh điều hướng điện thoại và nhắc sao lưu.
import {LAST_BACKUP_KEY} from './merge-ui.js';
const nav=document.querySelector('.nav'),more=document.getElementById('navMore');
const close=()=>{document.body.classList.remove('menu-open');more.setAttribute('aria-expanded','false');};
more.addEventListener('click',()=>{const on=document.body.classList.toggle('menu-open');more.setAttribute('aria-expanded',String(on));});
document.addEventListener('click',e=>{if(e.target.closest('[data-view]')){close();if(innerWidth<=820)scrollTo(0,0);}else if(!nav.contains(e.target)&&!more.contains(e.target))close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
const reminder=document.getElementById('backupReminder');
function remind(){const last=Number(localStorage.getItem(LAST_BACKUP_KEY)||0),has=Number(document.getElementById('allCount').textContent)>0;const due=localStorage.getItem('stt_sync_mark')===null&&has&&Date.now()-last>7*86400000;
 reminder.hidden=true;for(const b of [document.querySelector('.nav [data-view="settings"]'),more]){b.classList.toggle('alert',due);b.title=due?'Đã hơn 7 ngày chưa sao lưu':'';}}
new MutationObserver(remind).observe(document.getElementById('allCount'),{childList:true,characterData:true,subtree:true});remind();

// Nút sáng / tối. Chọn trùng với máy thì quay về tự theo máy.
const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
document.getElementById('themeToggle').addEventListener('click',()=>{
 const next=(root.dataset.theme||(system.matches?'dark':'light'))==='dark'?'light':'dark';
 if((next==='dark')===system.matches){delete root.dataset.theme;localStorage.removeItem('stt_theme');}else{root.dataset.theme=next;localStorage.setItem('stt_theme',next);}
});
