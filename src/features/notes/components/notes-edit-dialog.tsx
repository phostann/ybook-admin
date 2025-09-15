import { useState, useRef, useEffect } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Upload, X, Image, Video } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Editor } from '@/components/editor'
import {
  notesApi,
  uploadApi,
  NoteType,
  type NoteUpdateRequest,
  type ImageInfo,
} from '../api'
import { processEditorContent } from '../utils'
import { useNotesContext } from './notes-provider'

const noteFormSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title is too long'),
  content: z
    .string()
    .min(1, 'Content is required')
    .max(50000, 'Content is too long'),
  type: z.enum(NoteType),
})

type NoteFormValues = z.infer<typeof noteFormSchema>

interface FilePreview {
  file: File
  url: string
  width?: number
  height?: number
}

interface ExistingMedia {
  url: string
  width?: number
  height?: number
  isExisting: true
}

type MediaItem = FilePreview | ExistingMedia

export function NotesEditDialog() {
  const { isEditDialogOpen, setIsEditDialogOpen, currentNote, refreshTable } =
    useNotesContext()
  const [isLoading, setIsLoading] = useState(false)
  const [imageFiles, setImageFiles] = useState<MediaItem[]>([])
  const [videoFile, setVideoFile] = useState<MediaItem | null>(null)
  const [videoPoster, setVideoPoster] = useState<string | null>(null)

  const imageInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()

  const form = useForm<NoteFormValues>({
    resolver: zodResolver(noteFormSchema),
    defaultValues: {
      title: '',
      content: '',
      type: NoteType.IMAGE_TEXT,
    },
  })

  // Form state management
  const watchedType = form.watch('type')

  // Helper function to get image dimensions
  const getImageDimensions = (
    file: File
  ): Promise<{ width: number; height: number }> => {
    return new Promise((resolve, reject) => {
      const img = document.createElement('img')
      img.onload = () => {
        resolve({ width: img.naturalWidth, height: img.naturalHeight })
        URL.revokeObjectURL(img.src)
      }
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  }

  // Load existing note data when dialog opens
  useEffect(() => {
    if (isEditDialogOpen && currentNote) {
      form.reset({
        title: currentNote.title,
        content: currentNote.content,
        type: currentNote.type,
      })

      // Load existing media
      if (currentNote.type === NoteType.IMAGE_TEXT && currentNote.images) {
        setImageFiles(
          currentNote.images.map((img) => ({
            url: img.url,
            width: img.width,
            height: img.height,
            isExisting: true as const,
          }))
        )
      }

      if (currentNote.type === NoteType.VIDEO) {
        if (currentNote.video) {
          setVideoFile({ url: currentNote.video, isExisting: true })
        }
        if (currentNote.images && currentNote.images.length > 0) {
          const posterImage = currentNote.images[0]
          setVideoPoster(posterImage.url)
        }
      }
    }
  }, [isEditDialogOpen, currentNote, form])

  const generateVideoPoster = async (videoFile: File): Promise<string> => {
    return new Promise((resolve) => {
      const video = document.createElement('video')
      video.src = URL.createObjectURL(videoFile)
      video.addEventListener('loadedmetadata', () => {
        video.currentTime = 0
      })
      video.addEventListener('seeked', () => {
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(video, 0, 0)

        canvas.toBlob(
          (blob) => {
            if (blob) {
              const posterUrl = URL.createObjectURL(blob)
              resolve(posterUrl)
            }
          },
          'image/jpeg',
          0.8
        )
      })
    })
  }

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])

    for (const file of files) {
      if (file.type.startsWith('image/')) {
        try {
          const dimensions = await getImageDimensions(file)
          const preview: FilePreview = {
            file,
            url: URL.createObjectURL(file),
            width: dimensions.width,
            height: dimensions.height,
          }
          setImageFiles((prev) => [...prev, preview])
        } catch (error) {
          console.error('Failed to get image dimensions:', error)
          // Fallback: add without dimensions
          const preview: FilePreview = {
            file,
            url: URL.createObjectURL(file),
          }
          setImageFiles((prev) => [...prev, preview])
        }
      }
    }
  }

  const handleVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file && file.type.startsWith('video/')) {
      const videoPreview: FilePreview = {
        file,
        url: URL.createObjectURL(file),
      }
      setVideoFile(videoPreview)

      try {
        const poster = await generateVideoPoster(file)
        setVideoPoster(poster)
      } catch (error) {
        console.error('Failed to generate video poster:', error)
      }
    }
  }

  const removeImage = (index: number) => {
    setImageFiles((prev) => {
      const newFiles = [...prev]
      const item = newFiles[index]
      if ('file' in item) {
        URL.revokeObjectURL(item.url)
      }
      newFiles.splice(index, 1)
      return newFiles
    })
  }

  const removeVideo = () => {
    if (videoFile && 'file' in videoFile) {
      URL.revokeObjectURL(videoFile.url)
    }
    setVideoFile(null)

    if (videoPoster && videoPoster.startsWith('blob:')) {
      URL.revokeObjectURL(videoPoster)
    }
    setVideoPoster(null)
  }

  const updateMutation = useMutation({
    mutationFn: async (data: NoteFormValues) => {
      if (!currentNote) throw new Error('No note to update')

      setIsLoading(true)

      // Upload new files
      let images: ImageInfo[] = []
      let videoUrl = ''
      let posterImageInfo: ImageInfo | null = null

      if (data.type === NoteType.IMAGE_TEXT) {
        // Handle image files - keep existing ones and upload new ones
        const imagePromises = imageFiles.map(async (item) => {
          if ('file' in item) {
            const result = await uploadApi.upload(item.file)
            return {
              url: result.data.url,
              width: item.width || 0,
              height: item.height || 0,
            }
          } else {
            return {
              url: item.url,
              width: item.width || 0,
              height: item.height || 0,
            }
          }
        })
        images = await Promise.all(imagePromises)
      }

      if (data.type === NoteType.VIDEO) {
        // Handle video file
        if (videoFile) {
          if ('file' in videoFile) {
            const videoResult = await uploadApi.upload(videoFile.file)
            videoUrl = videoResult.data.url
          } else {
            videoUrl = videoFile.url
          }
        }

        // Handle video poster
        if (videoPoster) {
          if (videoPoster.startsWith('blob:')) {
            // New generated poster
            const response = await fetch(videoPoster)
            const blob = await response.blob()
            const posterFile = new File([blob], 'poster.jpg', {
              type: 'image/jpeg',
            })

            try {
              const posterDimensions = await getImageDimensions(posterFile)
              const posterResult = await uploadApi.upload(posterFile)
              posterImageInfo = {
                url: posterResult.data.url,
                width: posterDimensions.width,
                height: posterDimensions.height,
              }
            } catch (error) {
              console.error('Failed to get poster dimensions:', error)
              const posterResult = await uploadApi.upload(posterFile)
              posterImageInfo = {
                url: posterResult.data.url,
                width: 0,
                height: 0,
              }
            }
          } else {
            // Existing poster - try to get from current note data
            if (currentNote?.images && currentNote.images.length > 0) {
              const existingPoster = currentNote.images[0]
              posterImageInfo = {
                url: existingPoster.url,
                width: existingPoster.width,
                height: existingPoster.height,
              }
            } else {
              posterImageInfo = {
                url: videoPoster,
                width: 0,
                height: 0,
              }
            }
          }
        }
      }

      // 使用通用函数处理编辑器内容，提取纯文本
      const { textContent, labelIds } = processEditorContent(data.content)

      const noteData: NoteUpdateRequest = {
        title: data.title,
        content: textContent, // 使用提取的纯文本内容
        type: data.type,
        images:
          data.type === NoteType.IMAGE_TEXT
            ? images
            : posterImageInfo
              ? [posterImageInfo]
              : undefined,
        video: data.type === NoteType.VIDEO ? videoUrl : undefined,
        labelIds,
      }

      return await notesApi.update(currentNote.id, noteData)
    },
    onSuccess: () => {
      toast.success('Note updated successfully')
      queryClient.invalidateQueries({ queryKey: ['notes'] })
      refreshTable()
      // Force close dialog immediately without checking isLoading
      form.reset()
      imageFiles.forEach((file) => {
        if ('file' in file) {
          URL.revokeObjectURL(file.url)
        }
      })
      setImageFiles([])
      if (videoFile && 'file' in videoFile) {
        URL.revokeObjectURL(videoFile.url)
      }
      setVideoFile(null)
      if (videoPoster && videoPoster.startsWith('blob:')) {
        URL.revokeObjectURL(videoPoster)
      }
      setVideoPoster(null)
      setIsEditDialogOpen(false)
    },
    onError: (error) => {
      console.error('Update note error:', error)
      toast.error('Failed to update note')
    },
    onSettled: () => {
      setIsLoading(false)
    },
  })

  const onSubmit = (data: NoteFormValues) => {
    // Validation based on note type
    if (data.type === NoteType.IMAGE_TEXT && imageFiles.length === 0) {
      toast.error('Please upload at least one image for Image & Text note')
      return
    }
    if (data.type === NoteType.VIDEO && !videoFile) {
      toast.error('Please upload a video for Video note')
      return
    }

    updateMutation.mutate(data)
  }

  const handleClose = () => {
    if (!isLoading) {
      form.reset()
      // Clean up file URLs
      imageFiles.forEach((file) => {
        if ('file' in file) {
          URL.revokeObjectURL(file.url)
        }
      })
      setImageFiles([])
      if (videoFile && 'file' in videoFile) {
        URL.revokeObjectURL(videoFile.url)
      }
      setVideoFile(null)
      if (videoPoster && videoPoster.startsWith('blob:')) {
        URL.revokeObjectURL(videoPoster)
      }
      setVideoPoster(null)
      setIsEditDialogOpen(false)
    }
  }

  const handleDialogClose = (open: boolean) => {
    if (!open && !isLoading) {
      handleClose()
    }
  }

  return (
    <Dialog open={isEditDialogOpen} onOpenChange={handleDialogClose}>
      <DialogContent className='max-h-[90vh] max-w-4xl overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>Edit Note</DialogTitle>
          <DialogDescription>
            Update your note content and media.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className='space-y-4'>
            <FormField
              control={form.control}
              name='type'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Note Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder='Select note type' />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={NoteType.IMAGE_TEXT}>
                        <div className='flex items-center gap-2'>
                          <Image className='h-4 w-4' />
                          Image & Text
                        </div>
                      </SelectItem>
                      <SelectItem value={NoteType.VIDEO}>
                        <div className='flex items-center gap-2'>
                          <Video className='h-4 w-4' />
                          Video
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name='title'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder='Enter note title...' {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name='content'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Content</FormLabel>
                  <FormControl>
                    <Editor
                      className='border-border bg-background focus:ring-ring min-h-40 w-full rounded-lg border border-solid p-2 text-sm shadow-sm focus:ring-2 focus:ring-offset-2 focus:outline-none'
                      showLabelSelector
                      content={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                  <FormDescription>
                    You can use markdown formatting and # to mention labels.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Media Upload Section */}
            {watchedType === NoteType.IMAGE_TEXT && (
              <div className='space-y-4'>
                <div>
                  <label className='mb-2 block text-sm font-medium'>
                    Images (Required - at least 1 image)
                  </label>
                  <Button
                    type='button'
                    variant='outline'
                    onClick={() => imageInputRef.current?.click()}
                    className='w-full'
                  >
                    <Upload className='mr-2 h-4 w-4' />
                    Upload More Images
                  </Button>
                  <input
                    ref={imageInputRef}
                    type='file'
                    accept='image/*'
                    multiple
                    className='hidden'
                    onChange={handleImageSelect}
                  />
                </div>

                {imageFiles.length > 0 && (
                  <div className='masonry-grid'>
                    {imageFiles.map((file, index) => (
                      <div key={index} className='relative mb-3'>
                        <div className='bg-muted relative overflow-hidden rounded-lg'>
                          <img
                            src={file.url}
                            alt={`Preview ${index + 1}`}
                            className='block h-auto w-full'
                            loading='lazy'
                          />
                          {/* Show image dimensions if available */}
                          {file.width && file.height && (
                            <div className='absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 text-xs text-white'>
                              {file.width}×{file.height}
                            </div>
                          )}
                        </div>
                        <Button
                          type='button'
                          variant='destructive'
                          size='icon'
                          className='absolute -top-2 -right-2 z-10 h-6 w-6'
                          onClick={() => removeImage(index)}
                        >
                          <X className='h-3 w-3' />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {watchedType === NoteType.VIDEO && (
              <div className='space-y-4'>
                <div>
                  <label className='mb-2 block text-sm font-medium'>
                    Video (Required)
                  </label>
                  <Button
                    type='button'
                    variant='outline'
                    onClick={() => videoInputRef.current?.click()}
                    className='w-full'
                  >
                    <Video className='mr-2 h-4 w-4' />
                    {videoFile ? 'Replace Video' : 'Upload Video'}
                  </Button>
                  <input
                    ref={videoInputRef}
                    type='file'
                    accept='video/*'
                    className='hidden'
                    onChange={handleVideoSelect}
                  />
                </div>

                {videoFile && (
                  <div className='relative'>
                    <video
                      src={videoFile.url}
                      controls
                      className='max-h-48 w-full rounded border'
                    />
                    <Button
                      type='button'
                      variant='destructive'
                      size='icon'
                      className='absolute -top-2 -right-2 h-6 w-6'
                      onClick={removeVideo}
                    >
                      <X className='h-3 w-3' />
                    </Button>
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                onClick={handleClose}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type='submit' disabled={isLoading}>
                {isLoading ? 'Updating...' : 'Update Note'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
