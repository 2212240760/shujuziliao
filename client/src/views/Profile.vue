<template>
  <div class="page-container">
    <div class="page-header">
      <h2>个人中心</h2>
    </div>

    <el-row :gutter="20">
      <el-col :span="8">
        <el-card>
          <div class="user-card">
            <el-avatar :size="80" style="background: #409EFF; font-size: 32px">
              {{ userStore.userName.charAt(0) }}
            </el-avatar>
            <h3>{{ userStore.userInfo?.real_name }}</h3>
            <p>{{ userStore.userInfo?.username }}</p>
            <el-tag :type="userStore.isAdmin ? 'danger' : 'primary'" size="large">
              {{ userStore.isAdmin ? '管理员' : '普通用户' }}
            </el-tag>
            <div class="user-info-row">
              <span>注册时间：</span>
              <span>{{ userStore.userInfo?.created_at }}</span>
            </div>
          </div>
        </el-card>
      </el-col>

      <el-col :span="16">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>修改密码</span>
            </div>
          </template>
          <el-form ref="formRef" :model="form" :rules="rules" label-width="100px" style="max-width: 480px">
            <el-form-item label="原密码" prop="old_password">
              <el-input v-model="form.old_password" type="password" show-password />
            </el-form-item>
            <el-form-item label="新密码" prop="new_password">
              <el-input v-model="form.new_password" type="password" show-password />
            </el-form-item>
            <el-form-item label="确认密码" prop="confirm_password">
              <el-input v-model="form.confirm_password" type="password" show-password />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="submitting" @click="handleChange">
                确认修改
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'
import { changePassword } from '@/api'

const userStore = useUserStore()
const formRef = ref(null)
const submitting = ref(false)

const form = reactive({
  old_password: '',
  new_password: '',
  confirm_password: ''
})

const rules = {
  old_password: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
  new_password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, message: '密码至少6位', trigger: 'blur' }
  ],
  confirm_password: [
    { required: true, message: '请确认新密码', trigger: 'blur' },
    { validator: (rule, value, cb) => {
      if (value !== form.new_password) cb(new Error('两次密码不一致'))
      else cb()
    }, trigger: 'blur' }
  ]
}

const handleChange = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    submitting.value = true
    try {
      await changePassword(form)
      ElMessage.success('密码修改成功')
      Object.assign(form, { old_password: '', new_password: '', confirm_password: '' })
    } finally {
      submitting.value = false
    }
  })
}
</script>

<style lang="scss" scoped>
.user-card {
  text-align: center;
  padding: 20px 0;
  
  h3 {
    margin: 16px 0 4px;
    font-size: 18px;
    color: #303133;
  }
  
  p {
    color: #909399;
    margin-bottom: 16px;
  }
  
  .user-info-row {
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid #ebeef5;
    font-size: 13px;
    color: #606266;
  }
}

.card-header {
  font-weight: 600;
}
</style>
