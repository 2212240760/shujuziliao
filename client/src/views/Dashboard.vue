<template>
  <div class="page-container">
    <div class="page-header">
      <h2>数据概览</h2>
    </div>

    <el-row :gutter="20" class="stat-row">
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-content">
            <div class="stat-icon" style="background: #409EFF15; color: #409EFF">
              <el-icon :size="28"><UserFilled /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-value">{{ stats.userCount }}</div>
              <div class="stat-label">用户总数</div>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-content">
            <div class="stat-icon" style="background: #67C23A15; color: #67C23A">
              <el-icon :size="28"><FolderOpened /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-value">{{ stats.fileCount }}</div>
              <div class="stat-label">文件数量</div>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-content">
            <div class="stat-icon" style="background: #E6A23C15; color: #E6A23C">
              <el-icon :size="28"><Notebook /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-value">{{ stats.recordCount }}</div>
              <div class="stat-label">台账记录</div>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-content">
            <div class="stat-icon" style="background: #F56C6C15; color: #F56C6C">
              <el-icon :size="28"><Tickets /></el-icon>
            </div>
            <div class="stat-info">
              <div class="stat-value">{{ stats.templateCount }}</div>
              <div class="stat-label">台账模板</div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="16">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>快捷操作</span>
            </div>
          </template>
          <div class="quick-actions">
            <el-button type="primary" size="large" @click="$router.push('/files')">
              <el-icon><UploadFilled /></el-icon>
              上传文件资料
            </el-button>
            <el-button type="success" size="large" @click="$router.push('/ledger')">
              <el-icon><EditPen /></el-icon>
              录入台账记录
            </el-button>
            <el-button type="warning" size="large" @click="$router.push('/files')">
              <el-icon><Search /></el-icon>
              检索文件资料
            </el-button>
            <el-button type="info" size="large" @click="$router.push('/ledger')">
              <el-icon><Download /></el-icon>
              导出台账数据
            </el-button>
          </div>
        </el-card>
      </el-col>
      <el-col :span="8">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>最近操作</span>
            </div>
          </template>
          <el-timeline>
            <el-timeline-item
              v-for="log in recentLogs"
              :key="log.id"
              :timestamp="log.created_at"
              :color="getLogColor(log.action)"
            >
              <strong>{{ log.real_name || '系统' }}</strong>
              {{ log.detail }}
            </el-timeline-item>
            <el-timeline-item v-if="recentLogs.length === 0" type="primary">
              暂无操作记录
            </el-timeline-item>
          </el-timeline>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { reactive, onMounted } from 'vue'
import { getLogStats } from '@/api'

const stats = reactive({
  userCount: 0,
  fileCount: 0,
  recordCount: 0,
  templateCount: 0
})

const recentLogs = reactive([])

const getLogColor = (action) => {
  const map = {
    '登录': '#67C23A',
    '登出': '#909399',
    '创建': '#409EFF',
    '上传': '#409EFF',
    '删除': '#F56C6C',
    '更新': '#E6A23C',
    '导出': '#9B59B6'
  }
  for (const key in map) {
    if (action.includes(key)) return map[key]
  }
  return '#909399'
}

onMounted(async () => {
  try {
    const res = await getLogStats()
    Object.assign(stats, res.stats)
    recentLogs.splice(0, recentLogs.length, ...res.recentLogs)
  } catch (e) {}
})
</script>

<style lang="scss" scoped>
.stat-row {
  .stat-card {
    .stat-content {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    
    .stat-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    
    .stat-info {
      .stat-value {
        font-size: 28px;
        font-weight: 600;
        color: #303133;
        line-height: 1.2;
      }
      
      .stat-label {
        font-size: 13px;
        color: #909399;
        margin-top: 4px;
      }
    }
  }
}

.card-header {
  font-weight: 600;
  color: #303133;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 20px 0;
}
</style>
