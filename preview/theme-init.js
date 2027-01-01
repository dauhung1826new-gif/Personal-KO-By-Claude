// Chạy trước khi vẽ trang để không nháy màu. Không chọn gì thì theo cài đặt của máy.
try{const t=localStorage.getItem('stt_theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch{}
