<template>
  <div class="page-container">
    <div class="page-header">
      <h2>API Key 管理</h2>
    </div>

    <el-alert
      type="info"
      show-icon
      class="security-alert"
      :closable="false"
    >
      <div>
        API Key 是您请求本系统服务的重要凭证。<b>API Key 长期有效</b>，请您不要将密钥信息共享至公开环境，妥善保管并定期轮换密钥，避免因未经授权的使用造成安全风险或数据损失。
      </div>
    </el-alert>

    <div class="card-container">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="searchKeyword"
            placeholder="搜索名称 / Key前缀"
            style="width: 280px"
            clearable
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select v-model="statusFilter" placeholder="状态筛选" clearable style="width: 150px">
            <el-option label="有效" value="active" />
            <el-option label="已撤销" value="revoked" />
            <el-option label="已过期" value="expired" />
          </el-select>
        </div>
        <div class="toolbar-right">
          <el-button type="primary" @click="openCreateDialog">
            <el-icon><Plus /></el-icon>创建 API Key
          </el-button>
        </div>
      </div>

      <el-table :data="filteredList" v-loading="loading" stripe>
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column label="名称" min-width="180">
          <template #default="{ row }">
            <b>{{ row.name }}</b>
          </template>
        </el-table-column>
        <el-table-column label="Key" min-width="260">
          <template #default="{ row }">
            <span class="masked-key">
              <el-icon style="vertical-align: middle;"><Key /></el-icon>
              &nbsp;{{ row.masked_key }}
            </span>
            <el-button
              type="text"
              size="small"
              @click="copyText(row.masked_key, 'Key 掩码已复制')"
              style="margin-left: 8px;"
            >
              复制
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="权限" width="110">
          <template #default="{ row }">
            <el-tag :type="row.scope_label === '全部' ? 'primary' : (row.scope_label === '读写' ? 'success' : 'info')" size="small">
              {{ row.scope_label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="isAdmin" prop="owner" label="创建者" width="120" />
        <el-table-column label="有效期" width="170">
          <template #default="{ row }">
            <span v-if="!row.expires_at">永不过期</span>
            <span v-else>{{ row.expires_at }}</span>
          </template>
        </el-table-column>
        <el-table-column label="最后使用" width="170">
          <template #default="{ row }">
            <span v-if="!row.last_used_at" class="muted">未使用</span>
            <span v-else>{{ row.last_used_at }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)" size="small" effect="light">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" width="170" />
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-popconfirm
              title="确定撤销该 API Key？撤销后立即失效无法恢复"
              confirm-button-type="danger"
              @confirm="doRevoke(row)"
              :disabled="row.status !== 'active'"
            >
              <template #reference>
                <el-button
                  type="danger"
                  size="small"
                  :disabled="row.status !== 'active'"
                  text
                >
                  撤销
                </el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="createDialogVisible"
      title="创建 API Key"
      width="520px"
      @close="resetCreateForm"
    >
      <el-alert
        type="info"
        show-icon
        :closable="false"
        style="margin-bottom: 18px;"
      >
        <div>
          全部资源视图下，API Key 将默认创建至归属您的个人账号下
          <span v-if="isAdmin">（管理员可指定归属用户）</span>
        </div>
      </el-alert>

      <el-form :model="createForm" label-width="100px" label-position="right">
        <el-form-item v-if="isAdmin" label="归属用户">
          <el-select
            v-model="createForm.target_user_id"
            placeholder="选择归属用户（默认当前用户）"
            clearable
            style="width: 100%"
          >
            <el-option
              v-for="u in userOptions"
              :key="u.id"
              :label="(u.real_name ? u.real_name + ' / ' : '') + u.username"
              :value="u.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="名称" required>
          <el-input
            v-model="createForm.name"
            placeholder="请输入 API Key 名称，如「自动化脚本 Key」"
            maxlength="80"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="权限">
          <el-select
            v-model="createForm.scopes"
            multiple
            collapse-tags
            collapse-tags-tooltip
            placeholder="选择权限，默认全部"
            style="width: 100%"
          >
            <el-option label="全部（读写 + 管理）" value="*" />
            <el-option label="读写（可查询和写入）" value="write" />
            <el-option label="只读（仅 GET 查询）" value="read" />
          </el-select>
        </el-form-item>
        <el-form-item label="有效期">
          <el-select v-model="createForm.expires_days" placeholder="选择有效期（默认 90 天）" style="width: 100%">
            <el-option label="30 天" :value="30" />
            <el-option label="90 天" :value="90" />
            <el-option label="180 天" :value="180" />
            <el-option label="365 天" :value="365" />
            <el-option label="永不过期（不推荐）" :value="-1" />
          </el-select>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="doCreate" :loading="creating">创建</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="successDialogVisible"
      title="API Key 创建成功"
      width="620px"
      :close-on-click-modal="false"
      :close-on-press-escape="!canCloseSuccess"
      @close="afterClosedSuccess"
    >
      <el-alert
        type="error"
        show-icon
        :closable="false"
        style="margin-bottom: 18px;"
      >
        <div>
          ⚠️ 该 API Key <b>仅此一次</b> 显示明文，请您立即复制并妥善保存，后续无法再次查看！
        </div>
      </el-alert>

      <div class="success-body">
        <div class="success-label">Key 名称：</div>
        <div class="success-value">{{ createdKey?.name }}</div>

        <div class="success-label">权限：</div>
        <div class="success-value">{{ createdKey?.scope_label }}</div>

        <div class="success-label">有效期至：</div>
        <div class="success-value">{{ createdKey?.expires_at || '永不过期' }}</div>

        <div class="success-label" style="margin-top: 12px;">完整 API Key：</div>
        <div class="api-key-full">
          <span class="mono">{{ createdKey?.api_key }}</span>
          <el-button
            type="primary"
            @click="copyText(createdKey?.api_key, '✅ API Key 已复制到剪贴板')"
          >
            <el-icon><CopyDocument /></el-icon>复制
          </el-button>
        </div>

        <el-form class="ack-form" :model="ackForm" label-width="0">
          <el-form-item>
            <el-checkbox v-model="ackForm.saved">
              我已复制并保存该 API Key，确认关闭后无法再次查看明文
            </el-checkbox>
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button type="primary" @click="closeSuccessDialog" :disabled="!ackForm.saved">
          我已保存，关闭
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Search, Plus, Key, CopyDocument
} from '@element-plus/icons-vue'
import {
  getApiKeys, createApiKey, deleteApiKey, getUserList
} from '@/api'
import { useUserStore } from '@/store/user'

const userStore = useUserStore()
const isAdmin = computed(() => userStore.userInfo?.role === 'admin')

const loading = ref(false)
const list = ref([])
const searchKeyword = ref('')
const statusFilter = ref('')
const userOptions = ref([])

const createDialogVisible = ref(false)
const creating = ref(false)
const createForm = ref({
  name: '',
  scopes: ['*'],
  expires_days: 90,
  target_user_id: null
})
const createdKey = ref(null)
const successDialogVisible = ref(false)
const canCloseSuccess = ref(false)
const ackForm = ref({ saved: false })

const filteredList = computed(() => {
  let arr = list.value
  if (searchKeyword.value) {
    const kw = searchKeyword.value.toLowerCase()
    arr = arr.filter(r =>
      String(r.name || '').toLowerCase().includes(kw) ||
      String(r.key_prefix || '').toLowerCase().includes(kw)
    )
  }
  if (statusFilter.value) {
    arr = arr.filter(r => r.status === statusFilter.value)
  }
  return arr
})

const statusLabel = (s) => ({
  active: '有效',
  revoked: '已撤销',
  expired: '已过期'
})[s] || s

const statusTagType = (s) => ({
  active: 'success',
  revoked: 'info',
  expired: 'warning'
})[s] || ''

const loadKeys = async () => {
  loading.value = true
  try {
    const res = await getApiKeys()
    list.value = res?.list || []
  } catch (e) {} finally {
    loading.value = false
  }
}

const loadUserOptions = async () => {
  if (!isAdmin.value) return
  try {
    const res = await getUserList({ page: 1, page_size: 500 })
    userOptions.value = res?.list || []
  } catch (e) {}
}

const openCreateDialog = () => {
  createForm.value = {
    name: 'api-key-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14),
    scopes: ['*'],
    expires_days: 90,
    target_user_id: null
  }
  createDialogVisible.value = true
}

const resetCreateForm = () => {
  createForm.value = {
    name: '',
    scopes: ['*'],
    expires_days: 90,
    target_user_id: null
  }
}

const doCreate = async () => {
  const name = String(createForm.value.name || '').trim()
  if (!name) {
    ElMessage.warning('请填写 API Key 名称')
    return
  }
  let scopes = createForm.value.scopes || ['*']
  if (scopes.includes('*')) scopes = ['*']
  creating.value = true
  try {
    const payload = {
      name,
      scopes,
      expires_days: createForm.value.expires_days === -1 ? null : createForm.value.expires_days
    }
    if (isAdmin.value && createForm.value.target_user_id) {
      payload.target_user_id = createForm.value.target_user_id
    }
    const res = await createApiKey(payload)
    createdKey.value = res
    createDialogVisible.value = false
    ackForm.value.saved = false
    canCloseSuccess.value = false
    successDialogVisible.value = true
    await loadKeys()
  } finally {
    creating.value = false
  }
}

const copyText = (t, msg) => {
  if (!t) return
  navigator.clipboard.writeText(String(t))
    .then(() => ElMessage.success(msg || '已复制'))
    .catch(() => {
      const ta = document.createElement('textarea')
      ta.value = String(t)
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand('copy') && ElMessage.success(msg || '已复制') }
      catch (_) { ElMessage.warning('浏览器禁止自动复制，请手动选择复制') }
      document.body.removeChild(ta)
    })
}

const doRevoke = async (row) => {
  try {
    await deleteApiKey(row.id)
    ElMessage.success('已撤销该 API Key')
    await loadKeys()
  } catch (e) {}
}

const closeSuccessDialog = () => {
  if (!ackForm.value.saved) return
  canCloseSuccess.value = true
  successDialogVisible.value = false
}
const afterClosedSuccess = () => {
  createdKey.value = null
  ackForm.value.saved = false
  canCloseSuccess.value = false
}

onMounted(() => {
  loadKeys()
  loadUserOptions()
})
</script>

<style scoped>
.security-alert { margin-bottom: 20px; }
.toolbar {
  display: flex;
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 12px;
  flex-wrap: wrap;
}
.toolbar-left, .toolbar-right {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.masked-key {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  color: #606266;
  background: #f5f7fa;
  border-radius: 6px;
  padding: 3px 8px;
  display: inline-block;
}
.muted { color: #909399; }
.success-body { padding: 4px 8px 8px; }
.success-label { font-size: 13px; color: #909399; margin-top: 10px; }
.success-value { font-size: 14px; color: #303133; margin-top: 4px; }
.api-key-full {
  margin-top: 8px;
  background: #f0f2f5;
  border-radius: 8px;
  padding: 12px 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: space-between;
  border: 1px dashed #dcdfe6;
}
.mono {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 13.5px;
  word-break: break-all;
  color: #c0392b;
  font-weight: 600;
}
.ack-form { margin-top: 16px; }
</style>
