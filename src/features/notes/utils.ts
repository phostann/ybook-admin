/**
 * 笔记相关的工具函数
 */

/**
 * 从HTML内容中提取标签ID列表
 * @param htmlContent - 包含标签链接的HTML内容
 * @returns 标签ID数组
 */
export function extractLabelIds(htmlContent: string): number[] {
  if (!htmlContent) return []
  
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(htmlContent, 'text/html')
    const topicDomList = doc.querySelectorAll('a[data-label-id]')
    const labelIds: number[] = []

    topicDomList.forEach((dom) => {
      const labelIdStr = dom.getAttribute('data-label-id')
      if (labelIdStr != null) {
        const labelId = Number(labelIdStr)
        if (!isNaN(labelId) && labelId > 0) {
          labelIds.push(labelId)
        }
      }
    })

    // 去重并返回
    return Array.from(new Set(labelIds))
  } catch (error) {
    console.error('Failed to extract label IDs from HTML content:', error)
    return []
  }
}

/**
 * 从HTML内容中提取纯文本内容（保留换行符）
 * @param htmlContent - HTML内容
 * @returns 纯文本内容，保留换行符
 */
export function extractTextContent(htmlContent: string): string {
  if (!htmlContent) return ''
  
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(htmlContent, 'text/html')
    
    // 在提取文本前，先将 <br> 标签替换为换行符
    const brTags = doc.querySelectorAll('br')
    brTags.forEach(br => {
      const textNode = doc.createTextNode('\n')
      br.parentNode?.replaceChild(textNode, br)
    })
    
    return doc.body.textContent || ''
  } catch (error) {
    console.error('Failed to extract text content from HTML:', error)
    return htmlContent // 降级处理：返回原内容
  }
}

/**
 * 处理编辑器内容，提取标签ID和纯文本
 * @param htmlContent - 编辑器的HTML内容
 * @returns 包含标签ID列表和纯文本内容的对象
 */
export function processEditorContent(htmlContent: string): {
  labelIds: number[]
  textContent: string
} {
  return {
    labelIds: extractLabelIds(htmlContent),
    textContent: extractTextContent(htmlContent)
  }
}