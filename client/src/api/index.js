import request from '@/utils/request'

const API_BASE = (typeof __APP_API_BASE__ !== 'undefined' ? __APP_API_BASE__ : '') || ''
const UPLOADS_BASE = (typeof __APP_UPLOADS_BASE__ !== 'undefined' ? __APP_UPLOADS_BASE__ : '') || (API_BASE + '/uploads')

export const apiBaseUrl = () => API_BASE
export const uploadsBaseUrl = () => UPLOADS_BASE

const buildUrl = (path) => API_BASE + path

export const login = (data) => request.post('/api/auth/login', data)
export const logout = () => request.post('/api/auth/logout')
export const getProfile = () => request.get('/api/auth/profile')
export const changePassword = (data) => request.put('/api/auth/password', data)

export const getUserList = (params) => request.get('/api/users', { params })
export const createUser = (data) => request.post('/api/users', data)
export const updateUser = (id, data) => request.put(`/api/users/${id}`, data)
export const deleteUser = (id) => request.delete(`/api/users/${id}`)

export const getFileCategories = () => request.get('/api/files/categories')
export const getFileCategoriesTree = () => request.get('/api/files/categories/tree')
export const createFileCategory = (data) => request.post('/api/files/categories', data)
export const updateFileCategory = (id, data) => request.put(`/api/files/categories/${id}`, data)
export const deleteFileCategory = (id) => request.delete(`/api/files/categories/${id}`)
export const reorderFileCategories = (ids) => request.post('/api/files/categories/reorder', { ids })

export const getFileStats = () => request.get('/api/files/stats')
export const getFileList = (params) => request.get('/api/files', { params })
export const uploadFiles = (formData, onProgress) => request.post('/api/files/upload', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
  onUploadProgress: onProgress,
  timeout: 0
})
export const uploadFolder = (formData, onProgress) => request.post('/api/files/upload-folder', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
  onUploadProgress: onProgress,
  timeout: 0
})
export const batchDeleteFiles = (ids) => request.post('/api/files/batch-delete', { ids })
export const batchMoveFiles = (ids, category_id = null) => request.post('/api/files/batch-move', { ids, category_id })
export const updateFile = (id, data) => request.put(`/api/files/${id}`, data)
export const deleteFile = (id) => request.delete(`/api/files/${id}`)
export const getFilePreviewUrl = (id) => buildUrl(`/api/files/${id}/raw`)
export const downloadFile = (id, options = {}) => {
  const url = buildUrl(`/api/files/${id}/download`)
  const win = options.newWindow ? window.open(url, '_blank') : window.open(url)
  if (options.newWindow) return win
  return true
}
export const downloadFolderFile = (id, idx) => window.open(buildUrl(`/api/files/${id}/download-item?idx=${idx}`))
export const getFolderStructure = (id) => request.get(`/api/files/${id}/folder-structure`)

export const createTextRecord = (data) => request.post('/api/files/text', data)
export const getTextContent = (id) => request.get(`/api/files/${id}/content`)
export const updateTextRecord = (id, data) => request.put(`/api/files/text/${id}`, data)

export const getLedgerTemplates = () => request.get('/api/ledger/templates')
export const getLedgerTemplateFields = (id) => request.get(`/api/ledger/templates/${id}/fields`)
export const createLedgerTemplate = (data) => request.post('/api/ledger/templates', data)
export const updateLedgerTemplate = (id, data) => request.put(`/api/ledger/templates/${id}`, data)
export const deleteLedgerTemplate = (id) => request.delete(`/api/ledger/templates/${id}`)

export const getLedgerStats = () => request.get('/api/ledger/stats')
export const getLedgerRecords = (params) => request.get('/api/ledger/records', { params })
export const createLedgerRecord = (data) => request.post('/api/ledger/records', data)
export const updateLedgerRecord = (id, data) => request.put(`/api/ledger/records/${id}`, data)
export const deleteLedgerRecord = (id) => request.delete(`/api/ledger/records/${id}`)
export const exportLedger = (templateId) => {
  window.open(buildUrl(`/api/ledger/export/${templateId}`))
}
export const downloadLedgerImportTemplate = (templateId) => {
  window.open(buildUrl(`/api/ledger/import-template/${templateId}`))
}
export const importLedger = (templateId, formData, onProgress) => request.post(`/api/ledger/import/${templateId}`, formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
  onUploadProgress: onProgress,
  timeout: 0
})
export const batchDeleteLedgerRecords = (ids) => request.post('/api/ledger/records/batch-delete', { ids })
export const batchUpdateLedgerRecords = (ids, data_patch = {}) => request.post('/api/ledger/records/batch-update', { ids, data_patch })
export const checkDuplicateLedgerRecords = (template_id, fields = [], strict = true) => request.post('/api/ledger/records/duplicate-check', { template_id, fields, strict })
export const deleteAllLedgerRecords = (templateId, confirmName) => request.post(`/api/ledger/records/delete-all/${encodeURIComponent(templateId)}`, { confirm_name: confirmName })
export const getLedgerRecordsAdvanced = (params) => request.get('/api/ledger/records', { params, paramsSerializer: (obj) => {
  const parts = []
  Object.keys(obj).forEach(k => {
    const v = obj[k]
    if (v == null || v === '' || (Array.isArray(v) && v.length === 0)) return
    if (k === 'filters' && typeof v === 'object') {
      parts.push('filters=' + encodeURIComponent(JSON.stringify(v)))
      return
    }
    if (Array.isArray(v)) {
      v.forEach(item => parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(item)))
      return
    }
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v))
  })
  return parts.join('&')
}})

export const getLogList = (params) => request.get('/api/logs', { params })
export const getLogStats = () => request.get('/api/logs/stats')

export const getApiKeys = () => request.get('/api/api-keys')
export const createApiKey = (data) => request.post('/api/api-keys', data)
export const deleteApiKey = (id) => request.delete(`/api/api-keys/${id}`)
