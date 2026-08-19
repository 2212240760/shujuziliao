import axios from 'axios'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'
import router from '@/router'

let auth401Lock = false
const pendingRequests = new Map()

const API_BASE = (typeof __APP_API_BASE__ !== 'undefined' ? __APP_API_BASE__ : '') || ''

const request = axios.create({
  baseURL: API_BASE || '/',
  timeout: 30000
})

request.interceptors.request.use(
  config => {
    const userStore = useUserStore()
    if (userStore.token) {
      config.headers.Authorization = `Bearer ${userStore.token}`
    }
    const reqKey = `${config.method}_${config.url}_${Date.now()}`
    config._reqKey = reqKey
    const source = axios.CancelToken.source()
    config.cancelToken = source.token
    pendingRequests.set(reqKey, source)
    return config
  },
  error => Promise.reject(error)
)

request.interceptors.response.use(
  response => {
    if (response.config && response.config._reqKey) {
      pendingRequests.delete(response.config._reqKey)
    }
    return response.data
  },
  error => {
    if (error.config && error.config._reqKey) {
      pendingRequests.delete(error.config._reqKey)
    }
    if (axios.isCancel(error)) {
      return Promise.reject(error)
    }
    if (error.response) {
      const status = error.response.status
      const message = error.response.data?.message || '请求失败'
      
      if (status === 401) {
        if (!auth401Lock) {
          auth401Lock = true
          ElMessage.error('登录已过期，请重新登录')
          pendingRequests.forEach(src => { try { src.cancel('auth expired') } catch (_) {} })
          pendingRequests.clear()
          const userStore = useUserStore()
          userStore.logout()
          router.push('/login').finally(() => { setTimeout(() => { auth401Lock = false }, 1500) })
        }
      } else if (status === 403) {
        ElMessage.error('没有权限执行此操作')
      } else {
        ElMessage.error(message)
      }
      return Promise.reject(new Error(message))
    }
    ElMessage.error('网络连接失败')
    return Promise.reject(error)
  }
)

export default request
