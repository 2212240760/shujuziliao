<template>
  <div class="page-container">
    <div class="page-header">
      <h2>操作日志</h2>
    </div>

    <div class="card-container">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="searchKeyword"
            placeholder="搜索操作详情/用户"
            style="width: 280px"
            clearable
            @keyup.enter="loadLogs"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select v-model="moduleFilter" placeholder="选择模块" clearable style="width: 160px" @change="loadLogs">
            <el-option label="认证" value="认证" />
            <el-option label="用户管理" value="用户管理" />
            <el-option label="文件管理" value="文件管理" />
            <el-option label="台账管理" value="台账管理" />
          </el-select>
          <el-button @click="loadLogs">
            <el-icon><Search /></el-icon>查询
          </el-button>
        </div>
      </div>

      <el-table :data="logList" v-loading="loading" stripe>
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column prop="username" label="用户名" width="120" />
        <el-table-column prop="real_name" label="姓名" width="120" />
        <el-table-column prop="action" label="操作" width="100">
          <template #default="{ row }">
            <el-tag :type="getActionTagType(row.action)" size="small" effect="light">
              {{ row.action }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="module" label="模块" width="110" />
        <el-table-column prop="detail" label="操作详情" min-width="240" />
        <el-table-column prop="ip_address" label="IP地址" width="140" />
        <el-table-column prop="created_at" label="操作时间" width="180" />
      </el-table>

      <el-pagination
        class="pagination"
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :page-sizes="[20, 50, 100]"
        :total="total"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="loadLogs"
        @current-change="loadLogs"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getLogList } from '@/api'
import { Search } from '@element-plus/icons-vue'

const loading = ref(false)
const logList = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const searchKeyword = ref('')
const moduleFilter = ref('')

const getActionTagType = (action) => {
  if (action.includes('创建') || action.includes('登录') || action.includes('上传')) return 'success'
  if (action.includes('删除')) return 'danger'
  if (action.includes('更新') || action.includes('修改')) return 'warning'
  if (action.includes('导出')) return ''
  if (action.includes('登出')) return 'info'
  return 'primary'
}

const loadLogs = async () => {
  loading.value = true
  try {
    const res = await getLogList({
      page: page.value,
      page_size: pageSize.value,
      keyword: searchKeyword.value,
      module: moduleFilter.value
    })
    logList.value = res.list
    total.value = res.total
  } finally {
    loading.value = false
  }
}

onMounted(loadLogs)
</script>

<style lang="scss" scoped>
.pagination {
  margin-top: 20px;
  justify-content: flex-end;
  display: flex;
}
</style>
