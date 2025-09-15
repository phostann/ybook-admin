/**
 * 测试 processEditorContent 函数的换行符处理
 */
import { processEditorContent } from './utils'

// 测试函数
function testLineBreakHandling() {
  const htmlContent = `
    摄影师：@沈临崖（视频面授可咨询）<br>
    出镜：自己<br>
    40度的天气拍外景太酸爽啦<br>
    <a data-label-id="1">#来一点小小的二次元震撼<span class="hidden">[话题]#</span></a> 
    <a data-label-id="2">#逆水寒ol<span class="hidden">[话题]#</span></a>
  `
  
  const result = processEditorContent(htmlContent)
  console.log('Label IDs:', result.labelIds)
  console.log('Text Content:')
  console.log(result.textContent)
  console.log('--- Raw with escape chars ---')
  console.log(JSON.stringify(result.textContent))
}

// 注释掉测试调用，只是展示用法
// testLineBreakHandling()

export { testLineBreakHandling }