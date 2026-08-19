import { defineStore } from 'pinia'
import { login, logout, getProfile } from '@/api'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || '',
    userInfo: JSON.parse(localStorage.getItem('userInfo') || 'null')
  }),

  getters: {
    isLoggedIn: (state) => !!state.token,
    isAdmin: (state) => state.userInfo?.role === 'admin',
    userName: (state) => state.userInfo?.real_name || state.userInfo?.username || ''
  },

  actions: {
    async login(credentials) {
      const res = await login(credentials)
      this.token = res.token
      this.userInfo = res.user
      localStorage.setItem('token', res.token)
      localStorage.setItem('userInfo', JSON.stringify(res.user))
      return res
    },

    async logout() {
      try {
        await logout()
      } catch (e) {}
      this.clearAuth()
    },

    clearAuth() {
      this.token = ''
      this.userInfo = null
      localStorage.removeItem('token')
      localStorage.removeItem('userInfo')
    },

    async loadProfile() {
      try {
        const res = await getProfile()
        this.userInfo = res
        localStorage.setItem('userInfo', JSON.stringify(res))
        return res
      } catch (e) {
        this.clearAuth()
        throw e
      }
    }
  }
})
