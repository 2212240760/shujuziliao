<template>
  <div class="page-container">
    <div class="page-header">
      <h2>台账记录管理</h2>
    </div>

    <el-row :gutter="20">
      <el-col :span="5">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>台账模板</span>
              <el-button type="primary" link @click="openTemplateDialog()">
                <el-icon><Plus /></el-icon>新增
              </el-button>
            </div>
          </template>
          <div class="template-list">
            <div
              v-for="tpl in templates"
              :key="tpl.id"
              class="template-item"
              :class="{ active: currentTemplateId === tpl.id }"
              @click="selectTemplate(tpl)"
            >
              <div class="tpl-icon">
                <el-icon :size="20"><Notebook /></el-icon>
              </div>
              <div class="tpl-info">
                <div class="tpl-name">{{ tpl.name }}</div>
                <div class="tpl-count">{{ tpl.record_count }} 条记录</div>
              </div>
              <div class="tpl-actions" @click.stop>
                <el-button type="primary" link size="small" @click="openTemplateDialog(tpl)">
                  <el-icon><Edit /></el-icon>
                </el-button>
                <el-button type="danger" link size="small" @click="deleteTemplate(tpl)">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </div>
            </div>
            <div v-if="templates.length === 0" class="empty-tip">
              暂无模板，请点击右上角新增
            </div>
          </div>
        </el-card>
      </el-col>

      <el-col :span="19">
        <div class="card-container">
          <div class="toolbar">
            <div class="toolbar-left">
              <el-input
                v-model="searchKeyword"
                placeholder="搜索记录内容（全文）"
                style="width: 280px"
                clearable
                :disabled="!currentTemplateId"
                @keyup.enter="onDoSearch"
              >
                <template #prefix><el-icon><Search /></el-icon></template>
              </el-input>
              <el-button @click="onDoSearch" :disabled="!currentTemplateId">
                <el-icon><Search /></el-icon>查询
              </el-button>
              <el-button :type="advancedVisible ? 'primary' : ''" @click="advancedVisible = !advancedVisible" :disabled="!currentTemplateId">
                <el-icon><Search /></el-icon>高级查询
              </el-button>
              <el-button type="danger" plain :disabled="selectedIds.length === 0" @click="onBatchDelete">
                <el-icon><Delete /></el-icon>批量删除{{ selectedIds.length ? ` (${selectedIds.length})` : '' }}
              </el-button>
              <el-button type="danger" plain :disabled="!currentTemplateId || totalRecords <= 0" @click="onDeleteAll">
                <el-icon><Delete /></el-icon>清空本模板{{ totalRecords > 0 ? ` (${totalRecords})` : '' }}
              </el-button>
            </div>
            <div class="toolbar-right">
              <el-button type="warning" :disabled="!currentTemplateId" @click="openImportDialog">
                <el-icon><Upload /></el-icon>导入Excel
              </el-button>
              <el-button type="success" :disabled="!currentTemplateId" @click="handleExport">
                <el-icon><Download /></el-icon>导出Excel
              </el-button>
              <el-button type="primary" :disabled="!currentTemplateId" @click="openRecordDialog()">
                <el-icon><Plus /></el-icon>新增记录
              </el-button>
            </div>
          </div>

          <el-collapse v-if="currentTemplateId" v-model="advancedVisibleArr" class="advanced-panel" style="margin-bottom: 12px;">
            <el-collapse-item title="高级查询（字段组合筛选，条件之间按 AND 组合）" name="adv">
              <div v-if="dateFields.length" style="margin-bottom: 12px;">
                <el-row :gutter="16">
                  <el-col :span="6">
                    <el-select v-model="dateRangeField" placeholder="选择日期字段" style="width: 100%;">
                      <el-option
                        v-for="f in dateFields"
                        :key="f.key"
                        :label="f.label"
                        :value="f.key"
                      />
                    </el-select>
                  </el-col>
                  <el-col :span="14">
                    <el-date-picker
                      v-model="dateRange"
                      type="daterange"
                      value-format="YYYY-MM-DD"
                      start-placeholder="开始日期"
                      end-placeholder="结束日期"
                      range-separator="至"
                      style="width: 100%;"
                    />
                  </el-col>
                </el-row>
              </div>
              <el-row :gutter="16">
                <el-col v-for="field in currentFields" :key="'filter_'+field.key" :span="8" style="margin-bottom: 10px;">
                  <el-form-item :label="field.label" label-width="90px">
                    <el-select
                      v-if="field.type === 'select'"
                      v-model="advancedFilters[field.key]"
                      multiple
                      filterable
                      collapse-tags
                      collapse-tags-tooltip
                      placeholder="可多选（AND IN）"
                      clearable
                      style="width: 100%"
                    >
                      <el-option
                        v-for="opt in (field.options || [])"
                        :key="opt"
                        :label="opt"
                        :value="opt"
                      />
                    </el-select>
                    <el-input-number
                      v-else-if="field.type === 'number'"
                      v-model="advancedFilters[field.key]"
                      :min="Number.MIN_SAFE_INTEGER"
                      :max="Number.MAX_SAFE_INTEGER"
                      controls-position="right"
                      style="width: 100%"
                    />
                    <el-input
                      v-else
                      v-model="advancedFilters[field.key]"
                      :placeholder="'模糊搜索 ' + field.label"
                      clearable
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
              </el-row>
              <div style="text-align: right; margin-top: 4px;">
                <el-button size="small" @click="resetAdvancedFilters">清空条件</el-button>
                <el-button size="small" type="primary" @click="onDoSearch">应用筛选</el-button>
              </div>
            </el-collapse-item>
          </el-collapse>

          <el-empty
            v-if="!currentTemplateId"
            description="请选择左侧的台账模板"
            style="padding: 80px 0"
          />

          <el-table
            v-else
            :data="recordList"
            v-loading="loading"
            stripe
            height="640"
            @selection-change="onSelectionChange"
            @selection-change:clear="selectedIds = []"
          >
            <el-table-column type="selection" width="48" fixed="left" align="center" />
            <el-table-column prop="id" label="ID" width="70" fixed="left" />
            <el-table-column
              v-for="field in currentFields"
              :key="field.key"
              :label="field.label"
              :min-width="field.type === 'textarea' ? 220 : (field.key.indexOf('remark') !== -1 ? 200 : 140)"
              show-overflow-tooltip
            >
              <template #default="{ row }">
                <template v-if="field.type === 'select'">
                  <el-tag size="small" effect="light">{{ row.data[field.key] || '-' }}</el-tag>
                </template>
                <template v-else-if="field.type === 'number'">
                  {{ row.data[field.key] != null && row.data[field.key] !== '' ? row.data[field.key] : '-' }}
                </template>
                <template v-else>
                  {{ row.data[field.key] || '-' }}
                </template>
              </template>
            </el-table-column>
            <el-table-column prop="creator_name" label="创建人" width="100" />
            <el-table-column prop="created_at" label="创建时间" width="160" />
            <el-table-column label="操作" width="160" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link @click="openRecordDialog(row)">编辑</el-button>
                <el-button type="danger" link @click="deleteRecord(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>

          <el-pagination
            v-if="currentTemplateId"
            class="pagination"
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50]"
            :total="total"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="loadRecords"
            @current-change="loadRecords"
          />
        </div>
      </el-col>
    </el-row>

    <el-dialog
      v-model="templateDialogVisible"
      :title="isEditTemplate ? '编辑台账模板' : '新增台账模板'"
      width="640px"
      destroy-on-close
    >
      <el-form ref="templateFormRef" :model="templateForm" :rules="templateRules" label-width="100px">
        <el-form-item label="模板名称" prop="name">
          <el-input v-model="templateForm.name" placeholder="如：办公用品台账" />
        </el-form-item>
        <el-form-item label="模板描述">
          <el-input v-model="templateForm.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="字段配置">
          <div class="fields-editor">
            <div
              v-for="(field, index) in templateForm.fields"
              :key="index"
              class="field-row"
            >
              <el-input v-model="field.label" placeholder="字段标签" style="width: 120px" />
              <el-input v-model="field.key" placeholder="字段key" style="width: 120px" />
              <el-select v-model="field.type" style="width: 120px" @change="onFieldTypeChange(field)">
                <el-option label="文本" value="text" />
                <el-option label="数字" value="number" />
                <el-option label="日期" value="date" />
                <el-option label="下拉选择" value="select" />
                <el-option label="多行文本" value="textarea" />
              </el-select>
              <el-input
                v-if="field.type === 'select'"
                v-model="field.optionsText"
                placeholder="选项用逗号分隔"
                style="width: 160px"
              />
              <el-checkbox v-model="field.required">必填</el-checkbox>
              <el-button type="danger" link @click="removeField(index)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <el-button type="primary" plain @click="addField" style="margin-top: 8px">
              <el-icon><Plus /></el-icon>添加字段
            </el-button>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="templateDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="templateSubmitting" @click="submitTemplate">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="recordDialogVisible"
      :title="isEditRecord ? '编辑记录' : '新增记录'"
      :width="currentFields.length > 20 ? '860px' : '640px'"
      destroy-on-close
      top="6vh"
    >
      <el-form ref="recordFormRef" :model="recordForm" :rules="recordRules" label-width="120px" style="max-height: 72vh; overflow-y: auto; padding-right: 8px;">
        <el-form-item
          v-for="field in currentFields"
          :key="field.key"
          :label="field.label"
          :prop="`data.${field.key}`"
        >
          <el-input
            v-if="field.type === 'text'"
            v-model="recordForm.data[field.key]"
            :placeholder="`请输入${field.label}`"
            style="width: 100%"
          />
          <el-input-number
            v-else-if="field.type === 'number'"
            v-model="recordForm.data[field.key]"
            style="width: 100%"
            controls-position="right"
          />
          <el-date-picker
            v-else-if="field.type === 'date'"
            v-model="recordForm.data[field.key]"
            type="date"
            value-format="YYYY-MM-DD"
            :placeholder="`请选择${field.label}`"
            style="width: 100%"
          />
          <el-select
            v-else-if="field.type === 'select'"
            v-model="recordForm.data[field.key]"
            :placeholder="`请选择${field.label}`"
            style="width: 100%"
          >
            <el-option
              v-for="opt in field.options || []"
              :key="opt"
              :label="opt"
              :value="opt"
            />
          </el-select>
          <el-input
            v-else-if="field.type === 'textarea'"
            v-model="recordForm.data[field.key]"
            type="textarea"
            :rows="3"
            :placeholder="`请输入${field.label}`"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="recordDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="recordSubmitting" @click="submitRecord">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="importDialogVisible"
      :title="`导入Excel - ${currentTemplate?.name || ''}`"
      width="640px"
      destroy-on-close
    >
      <el-alert
        type="info"
        :closable="false"
        show-icon
        style="margin-bottom: 14px;"
        title="导入说明：第一行必须是表头，列名与系统模板的字段名一致即可，未匹配的列会被自动忽略。必填字段缺失的行会被记入失败清单。"
      />
      <div class="import-actions" style="display: flex; gap: 12px; align-items: center; margin-bottom: 16px;">
        <el-upload
          ref="uploadRef"
          :auto-upload="false"
          :limit="1"
          :on-change="onImportFileChange"
          :on-remove="onImportFileRemove"
          accept=".xlsx,.xls"
          :show-file-list="true"
          drag
          style="flex: 1;"
        >
          <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
          <div class="el-upload__text">把 Excel 拖到这里，或 <em>点击选择</em></div>
          <template #tip>
            <div class="el-upload__tip">支持 .xlsx / .xls，单文件最大 2GB</div>
          </template>
        </el-upload>
        <el-button type="primary" plain @click="handleDownloadTemplate">
          <el-icon><Download /></el-icon>下载导入模板
        </el-button>
      </div>

      <el-progress
        v-if="importProgressTotal > 0 && !importResult"
        :percentage="importProgress"
        :status="importProgress === 100 && !importResult ? '' : undefined"
        style="margin-bottom: 16px;"
      />
      <div v-if="importing" style="color: #909399; margin-bottom: 12px;">
        正在解析并批量入库，请耐心等待（10万级数据通常需要几分钟）...
      </div>

      <div v-if="importResult" class="import-result" style="margin-top: 8px;">
        <el-row :gutter="12" style="margin-bottom: 12px;">
          <el-col :span="8"><el-statistic title="总行数（不含表头）" :value="importResult.total" /></el-col>
          <el-col :span="8"><el-statistic title="成功入库" :value="importResult.success">
            <template #suffix><span style="font-size: 14px; color: #67C23A;">条</span></template>
          </el-statistic></el-col>
          <el-col :span="8"><el-statistic title="失败条数" :value="importResult.failed">
            <template #suffix><span style="font-size: 14px; color: #F56C6C;">条</span></template>
          </el-statistic></el-col>
        </el-row>
        <div style="margin-bottom: 8px; color: #909399;">
          匹配到的字段列：{{ importResult.matched_columns }} 列 · 耗时 {{ (importResult.duration_ms / 1000).toFixed(2) }} 秒
        </div>
        <el-table
          v-if="importResult.failures && importResult.failures.length"
          :data="importResult.failures"
          size="small"
          stripe
          height="260"
          style="margin-top: 8px;"
        >
          <el-table-column prop="row" label="Excel 行号" width="120" />
          <el-table-column prop="reason" label="失败原因" min-width="260" show-overflow-tooltip />
        </el-table>
        <div v-else-if="importResult.total_failures > 0" style="color: #909399; margin-top: 6px;">
          失败条目过多，仅展示前 200 条，共 {{ importResult.total_failures }} 条失败
        </div>
      </div>

      <template #footer>
        <el-button @click="importDialogVisible = false">{{ importResult ? '关闭' : '取消' }}</el-button>
        <el-button
          v-if="importResult"
          type="primary"
          @click="loadRecords(); loadTemplates(); importDialogVisible = false;"
        >关闭并刷新列表</el-button>
        <el-button
          v-else
          type="primary"
          :disabled="!importFile || importing"
          :loading="importing"
          @click="submitImport"
        >开始导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getLedgerTemplates, createLedgerTemplate, updateLedgerTemplate, deleteLedgerTemplate,
  getLedgerRecords, createLedgerRecord, updateLedgerRecord, deleteLedgerRecord, exportLedger,
  downloadLedgerImportTemplate, importLedger, batchDeleteLedgerRecords, getLedgerRecordsAdvanced,
  deleteAllLedgerRecords
} from '@/api'
import {
  Notebook, Plus, Edit, Delete, Search, Download, Upload, UploadFilled
} from '@element-plus/icons-vue'

const templates = ref([])
const currentTemplateId = ref(null)
const currentTemplate = ref(null)

const loading = ref(false)
const recordList = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const searchKeyword = ref('')

const selectedIds = ref([])
const advancedVisible = ref(false)
const advancedVisibleArr = ref([])
const advancedFilters = reactive({})
const dateRangeField = ref('')
const dateRange = ref([])

const dateFields = computed(() => (currentTemplate.value?.fields || []).filter(f => f.type === 'date'))
const currentFields = computed(() => currentTemplate.value?.fields || [])
const totalRecords = computed(() => Number(total.value || 0))

watch(advancedVisible, (v) => {
  advancedVisibleArr.value = v ? ['adv'] : []
})
watch(currentTemplateId, () => {
  Object.keys(advancedFilters).forEach(k => { delete advancedFilters[k] })
  dateRangeField.value = ''
  dateRange.value = []
  selectedIds.value = []
})
watch(dateFields, (list, oldList) => {
  if (!dateRangeField.value && list && list.length) {
    dateRangeField.value = list[0].key
  } else if (list && oldList && list.length && !list.find(f => f.key === dateRangeField.value)) {
    dateRangeField.value = list[0].key
  }
})

const resetAdvancedFilters = () => {
  Object.keys(advancedFilters).forEach(k => { delete advancedFilters[k] })
  dateRange.value = []
}

const onSelectionChange = (rows) => {
  selectedIds.value = (rows || []).map(r => r.id)
}

const onDoSearch = () => {
  page.value = 1
  loadRecords()
}

const onBatchDelete = async () => {
  if (selectedIds.value.length === 0) {
    ElMessage.warning('请先勾选要删除的记录')
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定删除已勾选的 ${selectedIds.value.length} 条记录吗？此操作不可恢复。`,
      '批量删除确认',
      { type: 'error', confirmButtonText: '确定删除', cancelButtonText: '取消' }
    )
  } catch (e) {
    return
  }
  loading.value = true
  try {
    const res = await batchDeleteLedgerRecords(selectedIds.value)
    ElMessage.success(res.message || '删除成功')
    selectedIds.value = []
    loadRecords()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || e?.message || '删除失败')
  } finally {
    loading.value = false
  }
}

const onDeleteAll = async () => {
  if (!currentTemplateId.value || !currentTemplate.value) {
    ElMessage.warning('请先选择一个台账模板')
    return
  }
  if (totalRecords.value <= 0) {
    ElMessage.warning('当前模板下没有任何记录')
    return
  }
  let inputName = ''
  try {
    const ret = await ElMessageBox.prompt(
      `此操作将一键清空模板【${currentTemplate.value.name}】下全部 ${totalRecords.value} 条记录，无法撤销！\n请输入模板名称【${currentTemplate.value.name}】以继续：`,
      '⚠️ 一键全量删除确认',
      {
        type: 'error',
        confirmButtonText: '我确认清空全部',
        cancelButtonText: '取消',
        inputPlaceholder: `请输入：${currentTemplate.value.name}`,
        inputValidator: (v) => {
          if (!v) return '请输入模板名称'
          if (String(v).trim() !== String(currentTemplate.value.name).trim()) {
            return `输入的名称必须与模板名称【${currentTemplate.value.name}】完全一致`
          }
          return true
        },
        beforeClose: (action, instance, done) => {
          if (action === 'confirm') {
            inputName = String(instance.inputValue || '').trim()
          }
          done()
        }
      }
    )
    if (ret && typeof ret.value !== 'undefined') inputName = String(ret.value).trim()
  } catch (e) {
    return
  }
  loading.value = true
  try {
    const res = await deleteAllLedgerRecords(currentTemplateId.value, inputName)
    ElMessage.success(res.message || '已清空')
    selectedIds.value = []
    advancedFilters.value = {}
    dateRange.value = []
    page.value = 1
    loadRecords()
  } catch (e) {
    ElMessage.error(e?.response?.data?.message || e?.message || '清空失败')
  } finally {
    loading.value = false
  }
}

const templateDialogVisible = ref(false)
const isEditTemplate = ref(false)
const editTemplateId = ref(null)
const templateFormRef = ref(null)
const templateSubmitting = ref(false)
const templateForm = reactive({
  name: '',
  description: '',
  fields: []
})
const templateRules = {
  name: [{ required: true, message: '请输入模板名称', trigger: 'blur' }]
}

const recordDialogVisible = ref(false)
const isEditRecord = ref(false)
const editRecordId = ref(null)
const recordFormRef = ref(null)
const recordSubmitting = ref(false)
const recordForm = reactive({
  template_id: null,
  data: {}
})
const recordRules = computed(() => {
  const rules = {}
  currentFields.value.forEach(f => {
    if (f.required) {
      rules[`data.${f.key}`] = [{ required: true, message: `请${f.type === 'select' ? '选择' : '输入'}${f.label}`, trigger: 'blur' }]
    }
  })
  return rules
})

const importDialogVisible = ref(false)
const uploadRef = ref(null)
const importFile = ref(null)
const importing = ref(false)
const importProgress = ref(0)
const importProgressTotal = ref(0)
const importResult = ref(null)

const openImportDialog = () => {
  if (!currentTemplateId.value) {
    ElMessage.warning('请先选择左侧模板')
    return
  }
  importFile.value = null
  importing.value = false
  importProgress.value = 0
  importProgressTotal.value = 0
  importResult.value = null
  if (uploadRef.value?.clearFiles) uploadRef.value.clearFiles()
  importDialogVisible.value = true
}
const onImportFileChange = (uploadFile) => {
  if (!uploadFile?.raw) return
  const f = uploadFile.raw
  if (!/\.(xlsx|xls)$/i.test(f.name || '')) {
    ElMessage.warning('请选择 .xlsx 或 .xls 文件')
    return
  }
  importFile.value = f
  importResult.value = null
}
const onImportFileRemove = () => {
  importFile.value = null
}
const handleDownloadTemplate = () => {
  if (!currentTemplateId.value) return
  downloadLedgerImportTemplate(currentTemplateId.value)
}
const submitImport = async () => {
  if (!currentTemplateId.value || !importFile.value) return
  importing.value = true
  importProgress.value = 0
  importProgressTotal.value = importFile.value.size || 1
  importResult.value = null
  const formData = new FormData()
  formData.append('file', importFile.value)
  try {
    const res = await importLedger(
      currentTemplateId.value,
      formData,
      (evt) => {
        if (!evt || !evt.total) return
        importProgressTotal.value = evt.total
        importProgress.value = Math.min(99, Math.round((evt.loaded / evt.total) * 100))
      }
    )
    importProgress.value = 100
    importResult.value = res
    if (res.success > 0) {
      ElMessage.success(`导入成功 ${res.success} 条，失败 ${res.failed || 0} 条`)
    } else {
      ElMessage.warning(`无成功记录，请检查失败清单（${res.failed || 0} 条失败）`)
    }
  } catch (e) {
    const msg = e?.response?.data?.message || e?.message || '导入失败'
    ElMessage.error(msg)
  } finally {
    importing.value = false
  }
}

const loadTemplates = async () => {
  const res = await getLedgerTemplates()
  templates.value = res
  if (currentTemplateId.value) {
    currentTemplate.value = templates.value.find(t => t.id === currentTemplateId.value) || null
  }
}

const selectTemplate = (tpl) => {
  currentTemplateId.value = tpl.id
  currentTemplate.value = tpl
  page.value = 1
  loadRecords()
}

const loadRecords = async () => {
  if (!currentTemplateId.value) return
  loading.value = true
  try {
    const filters = {}
    Object.keys(advancedFilters).forEach(k => {
      const v = advancedFilters[k]
      if (v == null || v === '' || (Array.isArray(v) && v.length === 0)) return
      filters[k] = v
    })
    const params = {
      page: page.value,
      page_size: pageSize.value,
      template_id: currentTemplateId.value,
      keyword: searchKeyword.value
    }
    if (Object.keys(filters).length) params.filters = filters
    if (dateRangeField.value && dateRange.value && dateRange.value.length === 2) {
      params.date_field = dateRangeField.value
      params.date_from = dateRange.value[0]
      params.date_to = dateRange.value[1]
    }
    const res = await getLedgerRecordsAdvanced(params)
    recordList.value = res.list
    total.value = res.total
  } finally {
    loading.value = false
  }
}

const openTemplateDialog = (row) => {
  isEditTemplate.value = !!row
  editTemplateId.value = row?.id || null
  if (row) {
    const fields = row.fields.map(f => ({
      ...f,
      optionsText: f.options ? f.options.join(',') : ''
    }))
    templateForm.name = row.name
    templateForm.description = row.description || ''
    templateForm.fields = fields
  } else {
    templateForm.name = ''
    templateForm.description = ''
    templateForm.fields = [
      { label: '名称', key: 'name', type: 'text', required: true, optionsText: '' }
    ]
  }
  templateDialogVisible.value = true
}

const addField = () => {
  templateForm.fields.push({
    label: '',
    key: '',
    type: 'text',
    required: false,
    optionsText: ''
  })
}

const removeField = (index) => {
  templateForm.fields.splice(index, 1)
}

const onFieldTypeChange = (field) => {
  if (field.type === 'select' && !field.optionsText) {
    field.optionsText = '选项1,选项2'
  }
}

const submitTemplate = async () => {
  if (!templateFormRef.value) return
  await templateFormRef.value.validate(async (valid) => {
    if (!valid) return
    if (!templateForm.fields.length) {
      ElMessage.error('至少配置一个字段')
      return
    }
    const invalidField = templateForm.fields.find(f => !f.label || !f.key)
    if (invalidField) {
      ElMessage.error('请填写所有字段的标签和key')
      return
    }
    templateSubmitting.value = true
    try {
      const fields = templateForm.fields.map(f => ({
        key: f.key,
        label: f.label,
        type: f.type,
        required: !!f.required,
        options: f.type === 'select' ? f.optionsText.split(',').map(s => s.trim()).filter(Boolean) : undefined
      }))
      const payload = {
        name: templateForm.name,
        description: templateForm.description,
        fields
      }
      if (isEditTemplate.value) {
        await updateLedgerTemplate(editTemplateId.value, payload)
        ElMessage.success('更新成功')
      } else {
        await createLedgerTemplate(payload)
        ElMessage.success('创建成功')
      }
      templateDialogVisible.value = false
      loadTemplates()
    } finally {
      templateSubmitting.value = false
    }
  })
}

const deleteTemplate = async (row) => {
  await ElMessageBox.confirm(`确定要删除模板 "${row.name}" 吗？\n如果模板下有记录将无法删除。`, '提示', { type: 'warning' })
  try {
    await deleteLedgerTemplate(row.id)
    ElMessage.success('删除成功')
    if (currentTemplateId.value === row.id) {
      currentTemplateId.value = null
      currentTemplate.value = null
    }
    loadTemplates()
  } catch (e) {}
}

const openRecordDialog = (row) => {
  isEditRecord.value = !!row
  editRecordId.value = row?.id || null
  recordForm.template_id = currentTemplateId.value
  if (row) {
    recordForm.data = { ...row.data }
  } else {
    recordForm.data = {}
    currentFields.value.forEach(f => {
      recordForm.data[f.key] = f.type === 'number' ? null : ''
    })
  }
  recordDialogVisible.value = true
}

const submitRecord = async () => {
  if (!recordFormRef.value) return
  await recordFormRef.value.validate(async (valid) => {
    if (!valid) return
    recordSubmitting.value = true
    try {
      if (isEditRecord.value) {
        await updateLedgerRecord(editRecordId.value, { data: recordForm.data })
        ElMessage.success('更新成功')
      } else {
        await createLedgerRecord({
          template_id: currentTemplateId.value,
          data: recordForm.data
        })
        ElMessage.success('创建成功')
      }
      recordDialogVisible.value = false
      loadRecords()
      loadTemplates()
    } finally {
      recordSubmitting.value = false
    }
  })
}

const deleteRecord = async (row) => {
  await ElMessageBox.confirm('确定要删除这条记录吗？', '提示', { type: 'warning' })
  try {
    await deleteLedgerRecord(row.id)
    ElMessage.success('删除成功')
    loadRecords()
    loadTemplates()
  } catch (e) {}
}

const handleExport = () => {
  exportLedger(currentTemplateId.value)
}

onMounted(loadTemplates)
</script>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}

.template-list {
  .template-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s;
    margin-bottom: 6px;
    position: relative;

    &:hover {
      background: #f5f7fa;
      .tpl-actions { opacity: 1; }
    }

    &.active {
      background: #ecf5ff;
      border: 1px solid #d9ecff;
    }

    .tpl-icon {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      background: #e6a23c22;
      color: #E6A23C;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .tpl-info {
      flex: 1;
      min-width: 0;

      .tpl-name {
        font-weight: 500;
        color: #303133;
        margin-bottom: 2px;
      }
      .tpl-count {
        font-size: 12px;
        color: #909399;
      }
    }

    .tpl-actions {
      opacity: 0;
      transition: opacity 0.2s;
      display: flex;
    }
  }

  .empty-tip {
    text-align: center;
    color: #909399;
    padding: 30px 0;
    font-size: 13px;
  }
}

.fields-editor {
  width: 100%;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 12px;
  background: #fafafa;

  .field-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
}

.pagination {
  margin-top: 20px;
  justify-content: flex-end;
  display: flex;
}
</style>
