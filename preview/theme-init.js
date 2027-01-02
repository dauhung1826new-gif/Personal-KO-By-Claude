// Chạy trước khi vẽ trang để không nháy màu. Không chọn gì thì theo cài đặt của máy.
try{const t=localStorage.getItem('stt_theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch{}

// Mặc định menu gọn: chỉ lưu, tìm, đọc. Bật lại công cụ học trong phần Đồng bộ & sao lưu.
(()=>{const root=document.documentElement,key='stt_all_tools';let on=false;try{on=localStorage.getItem(key)==='1';}catch{}
root.classList.toggle('all-tools',on);
addEventListener('DOMContentLoaded',()=>{const box=document.getElementById('allTools');if(!box)return;box.checked=on;box.addEventListener('change',()=>{root.classList.toggle('all-tools',box.checked);try{localStorage.setItem(key,box.checked?'1':'0');}catch{}});});})();
