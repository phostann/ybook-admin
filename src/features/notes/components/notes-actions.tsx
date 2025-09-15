import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EDITOR_CONFIG } from '@/components/editor'
import { notesApi, type NoteResponse } from '../api'
import { useNotesContext } from './notes-provider'

interface NotesActionsProps {
  note: NoteResponse
}

export function NotesActions({ note }: NotesActionsProps) {
  const [isLoading, setIsLoading] = useState(false)
  const queryClient = useQueryClient()
  const { setCurrentNote, setIsEditDialogOpen, refreshTable } =
    useNotesContext()

  /**
   * 将笔记内容转换为编辑器格式
   * 处理 #标签名[话题]# 格式，将其转换为可编辑的HTML标签链接
   */
  const convertContentForEditor = (content: string, labels: NoteResponse['labels']): string => {
    if (!content) return ''
    
    const container = document.createElement('div')
    const labelMap = new Map(labels.map(label => [label.name, label]))
    
    // 使用正则表达式匹配 #标签名[话题]# 格式
    const labelRegex = /#([^#]+)\[话题\]#/g
    let lastIndex = 0
    let match: RegExpExecArray | null
    
    while ((match = labelRegex.exec(content)) !== null) {
      const [fullMatch, labelName] = match
      const startIndex = match.index
      
      // 添加标签前的普通文本
      if (startIndex > lastIndex) {
        const textContent = content.slice(lastIndex, startIndex)
        if (textContent) {
          appendTextWithLineBreaks(container, textContent)
        }
      }
      
      // 创建标签链接元素
      const labelElement = createLabelElement(labelName, labelMap.get(labelName))
      container.appendChild(labelElement)
      
      lastIndex = startIndex + fullMatch.length
    }
    
    // 添加剩余的普通文本
    if (lastIndex < content.length) {
      const remainingText = content.slice(lastIndex)
      if (remainingText) {
        appendTextWithLineBreaks(container, remainingText)
      }
    }
    
    return container.innerHTML
  }

  /**
   * 将文本内容添加到容器，同时处理换行符
   */
  const appendTextWithLineBreaks = (container: HTMLElement, text: string): void => {
    // 将换行符分割文本
    const parts = text.split('\n')
    
    parts.forEach((part, index) => {
      // 添加文本部分
      if (part) {
        container.appendChild(document.createTextNode(part))
      }
      
      // 如果不是最后一部分，添加换行符
      if (index < parts.length - 1) {
        container.appendChild(document.createElement('br'))
      }
    })
  }

  /**
   * 创建标签链接元素
   */
  const createLabelElement = (labelName: string, label?: NoteResponse['labels'][0]): HTMLElement => {
    const linkElement = document.createElement('a')
    
    // 设置样式类名
    linkElement.className = 
      'text-blue-600 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/30 no-underline cursor-pointer'
    
    // 设置属性
    linkElement.setAttribute('contenteditable', 'false')
    linkElement.style.padding = EDITOR_CONFIG.LABEL_STYLES.padding
    linkElement.style.borderRadius = EDITOR_CONFIG.LABEL_STYLES.borderRadius
    
    // 添加显示文本（只显示 #标签名#，不包含[话题]）
    const displayText = document.createTextNode(`#${labelName}`)
    linkElement.appendChild(displayText)
    
    // 添加隐藏的标记（用于编辑器内部识别）
    const hiddenMarker = document.createElement('span')
    hiddenMarker.className = 'hidden'
    hiddenMarker.innerHTML = '[话题]#'
    linkElement.appendChild(hiddenMarker)
    
    // 如果找到对应的标签数据，设置相关属性
    if (label) {
      linkElement.setAttribute('data-topic', JSON.stringify(label))
      linkElement.setAttribute('data-label-id', String(label.id))
    }
    
    return linkElement
  }

  const handleEdit = () => {
    try {
      // 转换笔记内容为编辑器格式
      const editorContent = convertContentForEditor(note.content, note.labels)
      
      // 设置当前编辑的笔记数据
      setCurrentNote({ ...note, content: editorContent })
      setIsEditDialogOpen(true)
    } catch (error) {
      console.error('Error converting note content for editing:', error)
      toast.error('Failed to prepare note for editing')
    }
  }

  const togglePinMutation = useMutation({
    mutationFn: () => notesApi.togglePin(note.id),
    onSuccess: () => {
      toast.success(
        `Note ${note.isTop === '1' ? 'unpinned' : 'pinned'} successfully`
      )
      queryClient.invalidateQueries({ queryKey: ['notes'] })
      refreshTable()
    },
    onError: (error) => {
      console.error('Toggle pin error:', error)
      toast.error('Failed to toggle pin status')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => notesApi.delete(note.id),
    onSuccess: () => {
      toast.success('Note deleted successfully')
      queryClient.invalidateQueries({ queryKey: ['notes'] })
      refreshTable()
    },
    onError: (error) => {
      console.error('Delete error:', error)
      toast.error('Failed to delete note')
    },
  })

  const handleTogglePin = async () => {
    setIsLoading(true)
    try {
      await togglePinMutation.mutateAsync()
    } finally {
      setIsLoading(false)
    }
  }

  const handleDelete = async () => {
    if (
      !confirm(
        'Are you sure you want to delete this note? This action cannot be undone.'
      )
    ) {
      return
    }

    setIsLoading(true)
    try {
      await deleteMutation.mutateAsync()
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant='ghost' className='h-8 w-8 p-0' disabled={isLoading}>
          <span className='sr-only'>Open menu</span>
          <MoreHorizontal className='h-4 w-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onClick={handleEdit}>
          <Pencil className='mr-2 h-4 w-4' />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleTogglePin}>
          {note.isTop === '1' ? (
            <>
              <PinOff className='mr-2 h-4 w-4' />
              Unpin
            </>
          ) : (
            <>
              <Pin className='mr-2 h-4 w-4' />
              Pin
            </>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleDelete}
          className='text-red-600 focus:text-red-600'
        >
          <Trash2 className='mr-2 h-4 w-4' />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
