/** نهار (d) وليل (n). بيتحط على <html data-m> قبل أول رسم */
export const themeScript = `try{var m=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'n':'d');document.documentElement.dataset.m=m}catch(e){document.documentElement.dataset.m='d'}`;

