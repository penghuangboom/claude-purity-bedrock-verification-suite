// 临时调研脚本：抓取文档 HTML，去标签后按关键词抽取句子
const fs = require('fs');
const [, , file, pattern, limit = '80'] = process.argv;
let h = fs.readFileSync(file, 'utf8');
h = h
  .replace(/<script[\s\S]*?<\/script>/g, ' ')
  .replace(/<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&quot;/g, '"')
  .replace(/&#x27;/g, "'")
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ');
const re = new RegExp(pattern, 'i');
const out = [...new Set(h.split(/(?<=[.!?])\s+/).filter((x) => re.test(x) && x.length < 450))];
console.log(`${out.length} matches`);
console.log(out.slice(0, Number(limit)).join('\n'));
