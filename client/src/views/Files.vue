<template>
  <div class="page-container">
    <div class="page-header"><h2>文件资料管理</h2></div>
    <el-row :gutter="20">
      <el-col :span="5">
        <el-card>
          <template #header>
            <div class="card-header"><span>文件分类</span>
              <el-button type="primary" link @click="openCatDialog()"><el-icon><Plus /></el-icon>新增</el-button>
            </div>
          </template>
          <el-tree
            :data="treeCats"
            :default-expanded-keys="expandedKeys"
            :current-node-key="currentCatId"
            node-key="key"
            :expand-on-click-node="false"
            :highlight-current="true"
            @node-click="onCatClick"
            :props="{ label: 'label' }"
          >
            <template #default="{ node, data }">
              <span class="custom-tree-node">
                <span class="label">{{ data.label }}</span>
                <span class="count">
                  <el-tag size="small" effect="plain" round>{{ data.count || 0 }}</el-tag>
                </span>
              </span>
            </template>
          </el-tree>
        </el-card>
      </el-col>
      <el-col :span="19">
        <el-card>
          <div class="toolbar">
            <div class="toolbar-left">
              <el-input v-model="kw" placeholder="搜索名称/描述/标签/内容/文件夹内路径" style="width:340px" clearable @keyup.enter="page=1;load()">
                <template #prefix><el-icon><Search /></el-icon></template>
              </el-input>
              <el-button @click="page=1;load()"><el-icon><Search /></el-icon>查询</el-button>
              <el-button type="danger" :disabled="!selectedRows.length" @click="batchDel">
                <el-icon><Delete /></el-icon>批量删除 ({{ selectedRows.length }})
              </el-button>
            </div>
            <div class="toolbar-right">
              <el-button type="success" @click="openTextDialog()"><el-icon><EditPen /></el-icon>新建文字记录</el-button>
              <el-upload multiple :auto-upload="false" :on-change="handleFileSelect" :show-file-list="false" :before-upload="()=>false">
                <el-button type="primary"><el-icon><UploadFilled /></el-icon>上传文件</el-button>
              </el-upload>
              <el-button type="warning" @click="triggerFolderInput">
                <el-icon><FolderAdd /></el-icon>上传文件夹
              </el-button>
              <input ref="folderInputRef" type="file" webkitdirectory directory multiple style="display:none" @change="handleFolderSelect" />
            </div>
          </div>
          <el-table :data="list" v-loading="loading" stripe ref="fileTableRef" @selection-change="onSelectionChange" style="margin-top:16px">
            <el-table-column type="selection" width="55" align="center" />
            <el-table-column label="类型" width="70" align="center">
              <template #default="{row}">
                <el-tooltip :content="row.is_folder?'文件夹包':(row.is_text?'文字记录':'文件')">
                  <el-icon :size="22" :color="getFileIconColor(row)"><component :is="getFileIcon(row)" /></el-icon>
                </el-tooltip>
              </template>
            </el-table-column>
            <el-table-column label="名称/标题" min-width="380">
              <template #default="{row}">
                <div class="file-name-cell">
                  <span class="file-name" :title="row.description || row.original_name">
                    <el-tag v-if="row.is_text" size="small" type="primary" effect="plain" style="margin-right:6px">文字</el-tag>
                    <el-tag v-if="row.is_folder" size="small" type="warning" effect="dark" style="margin-right:6px">
                      📦 {{ row.folder_file_count || 0 }} 个文件
                    </el-tag>
                    {{ row.original_name }}
                  </span>
                  <div v-if="row.is_folder" class="file-path"><el-icon style="vertical-align:middle"><Folder /></el-icon><span>{{ row.description || '文件夹包' }}</span></div>
                  <div v-if="(row.webkit_relative_path || (row.description && row.description.startsWith('📁')))" class="file-path"><el-icon style="vertical-align:middle"><FolderOpened /></el-icon><span>{{ row.webkit_relative_path || '' }}</span></div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="分类" width="180">
              <template #default="{row}">
                {{ getCategoryLabel(row) }}
              </template>
            </el-table-column>
            <el-table-column label="大小" width="130" align="right">
              <template #default="{row}">{{ formatSize(row.file_size) }}</template>
            </el-table-column>
            <el-table-column label="下载" width="80" align="center" prop="download_count" />
            <el-table-column label="创建人" width="120" prop="uploader_name" />
            <el-table-column label="创建时间" width="170" prop="created_at" />
            <el-table-column label="操作" width="360" fixed="right">
              <template #default="{row}">
                <el-button v-if="row.is_text" type="primary" link @click="viewText(row)">查看</el-button>
                <el-button v-if="row.is_folder" type="warning" link @click="viewFolder(row)">浏览</el-button>
                <el-button v-if="!row.is_text && !row.is_folder && canPreview(row)" type="success" link @click="previewRow(row)">预览</el-button>
                <el-button type="primary" link @click="downloadRow(row)">{{ row.is_folder ? '全部下载' : '下载' }}</el-button>
                <el-button type="primary" link @click="openEdit(row)">编辑</el-button>
                <el-button type="danger" link @click="delRow(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div style="margin-top:16px;text-align:right">
            <el-pagination
              background layout="total, sizes, prev, pager, next, jumper"
              :current-page="page" :page-size="pageSize"
              :page-sizes="[10, 20, 50, 100]"
              :total="total"
              @current-change="p => { page = p; load(); }"
              @size-change="s => { pageSize = s; page = 1; load(); }"
            />
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="catDialog" :title="catMode==='create'?'新增分类':'编辑分类'" width="440px" destroy-on-close>
      <el-form ref="catFormRef" :model="catForm" :rules="catRules" label-width="80px">
        <el-form-item label="名称" prop="name"><el-input v-model="catForm.name" maxlength="50" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="catForm.description" type="textarea" :rows="2" maxlength="200" /></el-form-item>
        <el-form-item label="排序"><el-input-number v-model="catForm.sort_order" :min="0" :max="9999" controls-position="right" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="catDialog=false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCat">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="textDialog" :title="isEditText?'编辑文字记录':'新建文字记录'" width="680px" destroy-on-close top="5vh">
      <el-form ref="textFormRef" :model="textForm" :rules="textRules" label-width="80px">
        <el-form-item label="标题" prop="title"><el-input v-model="textForm.title" maxlength="200" /></el-form-item>
        <el-form-item label="分类">
          <el-select v-model="textForm.category_id" placeholder="选择分类/归属" style="width:100%">
            <el-option-group label="📁 文件资料管理 - 分类">
              <el-option v-for="c in categories" :key="'fc_'+c.id" :value="String(c.id)" :label="'📁 ' + c.name" />
            </el-option-group>
            <el-option-group label="📋 台账记录管理 - 台账模板">
              <el-option v-for="t in ledgerTemplates" :key="'tpl_'+t.id" :value="'ledger_'+t.id" :label="'📋 ' + t.name" />
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item label="标签"><el-input v-model="textForm.tags" placeholder="多个标签用逗号分开" maxlength="100" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="textForm.description" type="textarea" :rows="2" maxlength="500" /></el-form-item>
        <el-form-item label="内容" prop="content">
          <div style="width:100%">
            <div class="word-count-tip">共 {{ (textForm.content || '').length }} 字</div>
            <el-input v-model="textForm.content" type="textarea" :rows="18" placeholder="在此输入/粘贴文字内容..." maxlength="2000000" />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="textDialog=false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitText">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="viewDialog" :title="'查看文字 - ' + (viewData.title || '')" width="720px" top="5vh" destroy-on-close>
      <div class="view-word-meta">
        <el-tag type="primary">文字记录</el-tag>
        <span>创建时间：{{ viewData.created_at || '' }}</span>
      </div>
      <div style="margin-bottom:14px;display:flex;gap:8px">
        <el-button size="small" @click="viewWordWrap = !viewWordWrap"><el-icon><Operation /></el-icon>{{ viewWordWrap?'取消换行':'自动换行' }}</el-button>
        <el-button size="small" type="primary" link @click="copyContent"><el-icon><CopyDocument /></el-icon>复制全文</el-button>
        <el-button size="small" type="primary" link @click="downloadText({...viewData, original_name: viewData.title})"><el-icon><Download /></el-icon>下载为 .txt</el-button>
      </div>
      <pre class="view-word-content" :class="{wrap: viewWordWrap}">{{ viewData.content }}</pre>
      <template #footer><el-button @click="viewDialog=false">关闭</el-button></template>
    </el-dialog>

    <el-dialog v-model="folderViewDialog" :title="'浏览文件夹 - ' + folderViewData.name" width="1000px" top="4vh" destroy-on-close custom-class="preview-dialog">
      <div style="margin-bottom:12px;padding:10px 14px;background:#fafafa;border:1px solid #ebeef5;border-radius:6px;display:flex;align-items:center;gap:14px">
        <el-tag type="warning" effect="dark">📦 文件夹包</el-tag>
        <span><b>{{ folderViewData.total || 0 }}</b> 个文件 · 总大小：{{ formatSize(folderViewData.total_size || 0) }}</span>
        <el-input v-model="folderViewData.fkw" placeholder="搜索内部文件名/路径" size="default" style="width:260px;margin-left:auto" clearable />
        <el-button type="primary" @click="downloadAllFolder(folderViewData.row)"><el-icon><Download /></el-icon>全部下载</el-button>
      </div>
      <el-table :data="folderViewPaged" stripe size="small" max-height="55vh" border>
        <el-table-column label="#" width="60" align="center" prop="idx" />
        <el-table-column label="文件名" min-width="260" prop="name" show-overflow-tooltip />
        <el-table-column label="路径" min-width="260" show-overflow-tooltip>
          <template #default="{row}">
            <el-tag size="small" effect="plain" type="info">{{ getFolderDir(row.relative_path || row.name) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="大小" width="130" align="right"><template #default="{row}">{{ formatSize(row.size) }}</template></el-table-column>
        <el-table-column label="类型" width="120" prop="type" show-overflow-tooltip />
        <el-table-column label="操作" width="100" align="center">
          <template #default="{row}">
            <el-button type="primary" link size="small" @click="downloadFolderFile(folderViewData.row.id, row.idx)">下载</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div style="margin-top:10px;color:#909399;font-size:12px">显示前 {{ folderViewPaged.length }} / 共 {{ folderViewData.files.length }} 个文件（搜索后：{{ folderViewData.filtered.length }}）</div>
      <template #footer><el-button @click="folderViewDialog=false">关闭</el-button></template>
    </el-dialog>

    <el-dialog v-model="previewDialog" :title="'预览 - ' + previewData.name" width="1000px" top="4vh" destroy-on-close custom-class="preview-dialog">
      <div class="preview-container">
        <div class="preview-header" v-if="previewData.name">
          <el-tag :type="previewTagType" effect="dark" style="margin-right:8px">{{ previewTypeLabel }}</el-tag>
          <span class="preview-meta">大小：{{ formatSize(previewData.size || 0) }}</span>
          <span class="preview-meta" v-if="previewData.type">类型：{{ previewData.type }}</span>
        </div>
        <div class="preview-body">
          <div v-if="previewData.type==='image'" class="preview-image-wrap">
            <img :src="previewData.url" :alt="previewData.name" class="preview-image" />
          </div>
          <div v-else-if="previewData.type==='pdf'" class="preview-iframe-wrap">
            <iframe :src="previewData.url" class="preview-iframe" frameborder="0"></iframe>
          </div>
          <div v-else-if="previewData.type==='excel'" class="preview-excel-wrap">
            <el-alert v-if="previewData.errMsg" type="warning" :closable="false" show-icon style="margin-bottom:10px" :title="previewData.errMsg" />
            <div v-if="previewData.sheetTabs.length" class="excel-sheet-tabs">
              <el-radio-group v-model="previewData.activeSheet" size="default" @change="activeSheetChanged">
                <el-radio-button v-for="t in previewData.sheetTabs" :key="'sht_'+t.name" :label="t.name">{{ t.name }}</el-radio-button>
              </el-radio-group>
              <span class="sheet-count-tip">共 {{ previewData.sheetTabs.length }} 个工作表</span>
            </div>
            <el-table v-if="previewData.activeSheetData.length" :data="previewData.activeSheetData" stripe size="small" border max-height="55vh" class="preview-excel-table">
              <el-table-column v-for="(h,i) in (previewSheetHeaders)" :key="'eh_'+i" :prop="(h && String(h).trim()) ? String(h) : ('列'+(i+1))" :label="h || ('列'+(i+1))" min-width="130" show-overflow-tooltip />
            </el-table>
            <div v-else class="empty-tip-box"><el-empty description="该工作表没有数据" :image-size="80" /></div>
          </div>
          <div v-else-if="previewData.type==='word'" class="preview-word-wrap">
            <el-alert v-if="previewData.errMsg" type="warning" :closable="false" show-icon style="margin-bottom:10px" :title="previewData.errMsg" />
            <div v-if="previewData.htmlContent" class="preview-word-body" v-html="previewData.htmlContent"></div>
            <div v-else class="empty-tip-box"><el-empty description="该文档内容为空或无法解析" :image-size="80" /></div>
          </div>
          <div v-else-if="previewData.type==='powerpoint'" class="preview-unsupported">
            <el-icon :size="80" color="#E6A23C"><PresentFilled /></el-icon>
            <p>PPT 演示文稿（{{ previewData.name }}）</p>
            <el-alert v-if="previewData.errMsg" type="warning" :closable="false" show-icon style="max-width:480px;margin:20px auto" :title="previewData.errMsg" />
            <div style="margin-top:20px;display:flex;gap:12px;justify-content:center">
              <el-button type="success" size="large" v-if="previewData.url" @click="openInNewTab(previewData.url)"><el-icon><View /></el-icon>尝试在新窗口打开</el-button>
              <el-button type="primary" size="large" @click="downloadRow(previewData.row)"><el-icon><Download /></el-icon>下载后查看</el-button>
            </div>
          </div>
          <div v-else-if="previewData.type==='text'" class="preview-text-wrap">
            <div class="preview-text-toolbar">
              <el-button size="small" @click="previewTextWrap = !previewTextWrap"><el-icon><Operation /></el-icon>{{ previewTextWrap ? '取消换行' : '自动换行' }}</el-button>
              <el-button size="small" type="primary" link @click="copyTextPreview"><el-icon><CopyDocument /></el-icon>复制全文</el-button>
              <span class="text-count">共 {{ (previewData.textContent || '').length }} 字</span>
            </div>
            <pre class="preview-text" :class="{wrap: previewTextWrap}">{{ previewData.textContent }}</pre>
          </div>
          <div v-else-if="previewData.type==='video'" class="preview-media-wrap">
            <video controls class="preview-media"><source :src="previewData.url" />您的浏览器不支持该视频格式</video>
          </div>
          <div v-else-if="previewData.type==='audio'" class="preview-media-wrap">
            <div class="preview-audio-icon"><el-icon :size="80" color="#409EFF"><Headset /></el-icon></div>
            <audio controls class="preview-audio"><source :src="previewData.url" />您的浏览器不支持该音频格式</audio>
          </div>
          <div v-else class="preview-unsupported">
            <el-icon :size="80" color="#909399"><WarningFilled /></el-icon>
            <p>该文件类型暂不支持在线预览</p>
            <p class="tip">建议点击【下载】保存到本地后查看</p>
            <el-button type="primary" size="large" @click="downloadRow(previewData.row)"><el-icon><Download /></el-icon>下载文件</el-button>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="previewDialog=false">关闭</el-button>
        <el-button type="success" v-if="previewData.url && previewData.type!=='text'" @click="openInNewTab(previewData.url)"><el-icon><View /></el-icon>新窗口打开</el-button>
        <el-button type="primary" @click="downloadRow(previewData.row)"><el-icon><Download /></el-icon>下载文件</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="editDialog" title="编辑文件信息" width="520px" destroy-on-close>
      <el-form ref="editFormRef" :model="editForm" label-width="80px">
        <el-form-item label="名称"><el-input v-model="editForm.original_name" maxlength="200" /></el-form-item>
        <el-form-item label="分类">
          <el-select v-model="editForm.category_id" placeholder="选择分类/归属" style="width:100%" clearable>
            <el-option-group label="📁 文件资料管理 - 分类">
              <el-option v-for="c in categories" :key="'fc_'+c.id" :value="String(c.id)" :label="'📁 ' + c.name" />
            </el-option-group>
            <el-option-group label="📋 台账记录管理 - 台账模板">
              <el-option v-for="t in ledgerTemplates" :key="'tpl_'+t.id" :value="'ledger_'+t.id" :label="'📋 ' + t.name" />
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item label="标签"><el-input v-model="editForm.tags" placeholder="多个标签用逗号分开" maxlength="100" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="editForm.description" type="textarea" :rows="3" maxlength="500" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialog=false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitEdit">确定</el-button>
      </template>
    </el-dialog>

  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as Icons from '@element-plus/icons-vue'
import * as XLSX from 'xlsx'
import mammoth from 'mammoth'
import {
  getFileCategories, createFileCategory, updateFileCategory, deleteFileCategory,
  getFileList, uploadFiles, uploadFolder, updateFile, deleteFile, batchDeleteFiles,
  downloadFile, downloadFolderFile, getFolderStructure,
  createTextRecord, getTextContent, updateTextRecord
} from '@/api'

const loading = ref(false); const submitting = ref(false);
const categories = ref([]); const ledgerTemplates = ref([]);
const page = ref(1); const pageSize = ref(10); const kw = ref(''); const currentCatId = ref('');
const list = ref([]); const total = ref(0);
const fileTableRef = ref(null);
const selectedRows = ref([]);
const onSelectionChange = (rows) => { selectedRows.value = rows || []; };

const folderInputRef = ref(null);
const triggerFolderInput = () => folderInputRef.value && folderInputRef.value.click();

const fileCatCount = ref({});
const treeCats = computed(() => {
  const all = {
    key: '',
    label: '全部资料',
    count: total.value,
    data: { type: 'all', id: '' }
  };
  const items = [
    all,
    ...categories.value.map(c => ({
      key: String(c.id),
      label: c.name,
      count: c.file_count || 0,
      data: { type: 'file_cat', id: c.id }
    }))
  ];
  return items;
});
const expandedKeys = ref(['']);
const onCatClick = (data) => { currentCatId.value = data.key || ''; page.value = 1; load(); };

const parseCatId = (cid) => {
  if (!cid) return { kind: 'none' };
  if (typeof cid === 'string' && cid.startsWith('ledger_')) return { kind: 'ledger', id: cid.slice(7) };
  return { kind: 'file_cat', id: cid };
};
const getCategoryLabel = (row) => {
  const p = parseCatId(row.category_id);
  if (p.kind === 'none') return '-';
  if (p.kind === 'file_cat') {
    const c = categories.value.find(x => String(x.id) === String(p.id));
    return '📁 ' + (c ? c.name : (row.category_name || '未知分类'));
  }
  const t = ledgerTemplates.value.find(x => String(x.id) === String(p.id));
  return '📋 ' + (t ? t.name : '台账模板:' + p.id);
};

const formatSize = (bytes) => {
  const n = Number(bytes) || 0;
  if (n === 0) return '0 B';
  const k = 1024; const sizes = ['B','KB','MB','GB','TB'];
  const i = Math.floor(Math.log(n) / Math.log(k));
  return (n / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2) + ' ' + sizes[i];
};

const getFileIcon = (row) => {
  if (row.is_folder) return 'FolderOpened';
  if (row.is_text) return 'Notebook';
  const ft = (row.file_type || '').toLowerCase();
  const nm = (row.original_name || '').toLowerCase();
  if (/\.(xls[xmb]?|csv|ods)$/.test(nm) || ft.includes('excel') || ft.includes('spreadsheet')) return 'Grid';
  if (/\.(docx?|rtf|odt)$/.test(nm) || ft.includes('word') || ft === 'application/msword') return 'Document';
  if (/\.(pptx?|ppsx?|odp)$/.test(nm) || ft.includes('powerpoint') || ft.includes('presentation')) return 'Present';
  if (nm.endsWith('.pdf') || ft === 'application/pdf') return 'Tickets';
  if (ft.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp|svg|ico)$/.test(nm)) return 'Picture';
  if (ft.startsWith('video/') || /\.(mp4|webm|ogg|mov|avi|mkv)$/.test(nm)) return 'VideoCamera';
  if (ft.startsWith('audio/') || /\.(mp3|wav|flac|aac|m4a)$/.test(nm)) return 'Microphone';
  if (/\.zip$|\.rar$|\.7z$|\.tar$|\.gz$/.test(nm)) return 'Folder';
  return 'Document';
};
const getFileIconColor = (row) => {
  if (row.is_folder) return '#E6A23C';
  if (row.is_text) return '#409EFF';
  const nm = (row.original_name || '').toLowerCase();
  if (nm.endsWith('.pdf')) return '#F56C6C';
  if (/\.(xls[xmb]?|csv|ods)$/.test(nm)) return '#67C23A';
  if (/\.(docx?|rtf|odt)$/.test(nm)) return '#409EFF';
  if (/\.(pptx?|ppsx?|odp)$/.test(nm)) return '#E6A23C';
  return '#909399';
};
const folderCountOf = (row) => {
  try {
    if (row && row.is_folder && row.folder_structure) {
      const arr = Array.isArray(row.folder_structure) ? row.folder_structure : JSON.parse(row.folder_structure);
      return arr.length;
    }
  } catch (e) {}
  return 0;
};

const load = async () => {
  loading.value = true;
  try {
    let cid = currentCatId.value;
    let queryCid = '';
    let needFilterLedger = false;
    if (cid) {
      const p = parseCatId(cid);
      if (p.kind === 'file_cat') queryCid = p.id;
      else needFilterLedger = true;
    }
    const r = await getFileList({ page: page.value, page_size: pageSize.value, keyword: kw.value, category_id: queryCid });
    let arr = (r && r.list) ? r.list : [];
    const ledgerCid = needFilterLedger ? cid : null;
    if (ledgerCid) arr = arr.filter(x => String(x.category_id || '') === String(ledgerCid));
    for (const x of arr) { if (x.is_folder) x.folder_file_count = folderCountOf(x); }
    list.value = arr;
    total.value = needFilterLedger ? arr.length : (r.total || 0);
  } catch (e) { ElMessage.error('加载失败'); } finally { loading.value = false; }
};

const loadCategories = async () => {
  try {
    const r = await getFileCategories();
    if (r) {
      if (Array.isArray(r)) { categories.value = r; ledgerTemplates.value = []; }
      else { categories.value = r.categories || []; ledgerTemplates.value = r.templates || []; }
    }
  } catch (e) {}
};

/* ---------------- 分类 ---------------- */
const catDialog = ref(false); const catMode = ref('create'); const catFormRef = ref(null);
const catForm = reactive({ id: null, name: '', description: '', sort_order: 0 });
const catRules = { name: [{ required: true, message: '请输入分类名称', trigger: 'blur' }] };
const openCatDialog = (c) => {
  if (c) {
    catMode.value = 'edit';
    Object.assign(catForm, { id: c.id, name: c.name, description: c.description || '', sort_order: c.sort_order || 0 });
  } else {
    catMode.value = 'create';
    Object.assign(catForm, { id: null, name: '', description: '', sort_order: 0 });
  }
  catDialog.value = true;
};
const submitCat = async () => {
  await catFormRef.value.validate();
  submitting.value = true;
  try {
    if (catMode.value === 'create') await createFileCategory({ ...catForm });
    else await updateFileCategory(catForm.id, { ...catForm });
    ElMessage.success('操作成功');
    catDialog.value = false;
    await loadCategories(); await load();
  } finally { submitting.value = false; }
};
const delCat = async (c) => {
  await ElMessageBox.confirm(`确定要删除分类「${c.name}」吗？`, '提示', { type: 'warning' }).catch(() => { throw 1; });
  await deleteFileCategory(c.id);
  ElMessage.success('删除成功');
  await loadCategories(); await load();
};

/* ---------------- 上传 ---------------- */
const handleFileSelect = async (uf) => {
  const files = Array.isArray(uf) ? uf : [uf];
  submitting.value = true;
  try {
    const fd = new FormData();
    const cat = parseCatId(currentCatId.value);
    if (cat.kind === 'file_cat') fd.append('category_id', cat.id);
    else if (cat.kind === 'ledger') fd.append('category_id', currentCatId.value);
    for (const f of files) fd.append('files', f.raw || f);
    await uploadFiles(fd);
    ElMessage.success('上传完成');
    await load();
  } catch (e) { ElMessage.error('上传失败：' + (e.message || '')); } finally { submitting.value = false; }
};

const handleFolderSelect = async (e) => {
  const fileList = Array.from(e.target.files || []);
  e.target.value = '';
  if (!fileList.length) return;
  submitting.value = true;
  try {
    const folderName = (fileList[0].webkitRelativePath || fileList[0].name || '').split('/')[0] || '未命名文件夹';
    const fd = new FormData();
    const cat = parseCatId(currentCatId.value);
    if (cat.kind === 'file_cat') fd.append('category_id', cat.id);
    else if (cat.kind === 'ledger') fd.append('category_id', currentCatId.value);
    fd.append('folder_name', folderName);
    const relpaths = fileList.map(f => f.webkitRelativePath || f.name);
    fd.append('metadata', JSON.stringify(relpaths));
    for (const f of fileList) fd.append('files', f);
    ElMessage.info(`开始导入文件夹「${folderName}」，共 ${fileList.length} 个文件...`);
    const r = await uploadFolder(fd);
    ElMessage.success(`文件夹导入完成：${r.total} 个文件，总大小 ${formatSize(r.total_size)}`);
    await load();
  } catch (e) { ElMessage.error('导入失败：' + (e.message || '')); } finally { submitting.value = false; }
};

/* ---------------- 文字记录 ---------------- */
const textDialog = ref(false); const isEditText = ref(false); const editTextId = ref(null);
const textFormRef = ref(null);
const textForm = reactive({ title: '', content: '', category_id: '', tags: '', description: '' });
const textRules = {
  title: [{ required: true, message: '请输入标题', trigger: 'blur' }],
  content: [{ required: true, message: '请输入文字内容', trigger: 'blur' }]
};
const openTextDialog = (row) => {
  isEditText.value = !!row; editTextId.value = row?.id || null;
  const textCat = categories.value.find(c => c.name === '文字笔记');
  if (row) {
    getTextContent(row.id).then(r => {
      Object.assign(textForm, {
        title: r.title || row.original_name,
        content: r.content || '',
        category_id: String(r.category_id || row.category_id || ''),
        tags: r.tags || row.tags || '',
        description: r.description || row.description || ''
      });
    }).catch(() => {});
  } else {
    Object.assign(textForm, {
      title: '', content: '',
      category_id: textCat ? String(textCat.id) : (currentCatId.value || ''),
      tags: '', description: ''
    });
  }
  textDialog.value = true;
};
const submitText = async () => {
  await textFormRef.value.validate();
  submitting.value = true;
  try {
    if (isEditText.value) await updateTextRecord(editTextId.value, { ...textForm });
    else await createTextRecord({ ...textForm });
    ElMessage.success('保存成功');
    textDialog.value = false;
    await load();
  } finally { submitting.value = false; }
};

const viewDialog = ref(false); const viewWordWrap = ref(true);
const viewData = reactive({ title: '', content: '', created_at: '', category_id: '', description: '', tags: '' });
const viewText = async (row) => {
  try {
    const r = await getTextContent(row.id);
    Object.assign(viewData, {
      title: r.title || row.original_name,
      content: r.content || '',
      created_at: r.created_at || row.created_at,
      category_id: r.category_id || '',
      description: r.description || '',
      tags: r.tags || ''
    });
    viewDialog.value = true;
  } catch (e) { ElMessage.error('加载内容失败'); }
};
const copyContent = async () => {
  try { await navigator.clipboard.writeText(viewData.content || ''); ElMessage.success('已复制'); }
  catch (e) { ElMessage.error('复制失败'); }
};
const downloadText = (row) => {
  const blob = new Blob([row.content || ''], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (row.title || row.original_name || 'text') + '.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* ---------------- 文件夹浏览 ---------------- */
const folderViewDialog = ref(false);
const folderViewData = reactive({ name: '', total: 0, total_size: 0, files: [], filtered: [], fkw: '', row: null });
const folderViewPage = ref(1);
const folderViewPaged = computed(() => {
  const all = folderViewData.filtered.length ? folderViewData.filtered : folderViewData.files;
  return all.slice(0, 500);
});
const getFolderDir = (rp) => {
  if (!rp) return '';
  const parts = rp.split('/').filter(Boolean);
  return parts.slice(0, -1).join('/') || '';
};
const updateFolderFilter = () => {
  const k = (folderViewData.fkw || '').trim();
  if (!k) { folderViewData.filtered = folderViewData.files.slice(); return; }
  const lk = k.toLowerCase();
  folderViewData.filtered = folderViewData.files.filter(f =>
    (f.name || '').toLowerCase().includes(lk) || (f.relative_path || '').toLowerCase().includes(lk)
  );
};
let folderKwTimer = null;
const onFkwWatch = () => {
  if (folderKwTimer) clearTimeout(folderKwTimer);
  folderKwTimer = setTimeout(updateFolderFilter, 200);
};
const viewFolder = async (row) => {
  try {
    const r = await getFolderStructure(row.id);
    folderViewData.name = r.name || row.original_name;
    folderViewData.total = r.total || 0;
    folderViewData.total_size = r.total_size || 0;
    folderViewData.files = (r.items || []).map((x, i) => ({ ...x, idx: x.idx || i + 1 }));
    folderViewData.fkw = ''; folderViewData.row = row;
    updateFolderFilter();
    folderViewDialog.value = true;
  } catch (e) { ElMessage.error('读取文件夹结构失败'); }
};

const downloadAllFolder = async (row) => {
  try {
    const r = await getFolderStructure(row.id);
    const items = r.items || [];
    if (!items.length) return ElMessage.warning('该文件夹为空');
    await ElMessageBox.confirm(`共 ${items.length} 个文件，将调用浏览器依次下载，是否继续？`, '提示', { type: 'info' }).catch(() => { throw 1; });
    for (let i = 0; i < items.length; i++) {
      const idx = items[i].idx || (i + 1);
      setTimeout(() => downloadFolderFile(row.id, idx), i * 120);
    }
    ElMessage.success(`已触发 ${items.length} 个文件下载`);
  } catch (e) { if (e !== 1) ElMessage.error('下载失败'); }
};

/* ---------------- 预览 ---------------- */
const previewDialog = ref(false);
const previewTextWrap = ref(true);
const previewData = reactive({
  id: null, name: '', type: '', url: '', size: 0, file_type: '', textContent: '', row: null,
  htmlContent: '', sheetTabs: [], activeSheet: '', activeSheetData: [],
  errMsg: ''
});
const previewTypeLabel = computed(() => ({
  image: '图片', pdf: 'PDF文档', text: '文本文件', video: '视频', audio: '音频',
  word: 'Word文档', excel: 'Excel表格', powerpoint: 'PPT演示文稿', unknown: '未知类型'
}[previewData.type] || '文件'));
const previewTagType = computed(() => ({
  image: 'warning', pdf: 'danger', text: 'success', video: 'primary', audio: 'success',
  word: '', excel: 'success', powerpoint: 'warning', unknown: 'info'
}[previewData.type] || 'info'));
const previewSheetHeaders = computed(() => {
  const t = previewData.sheetTabs.find(x => x.name === previewData.activeSheet);
  return (t && t.headers) ? t.headers : [];
});
const detectPreviewType = (row) => {
  const ftype = (row.file_type || '').toLowerCase();
  const name = (row.original_name || '').toLowerCase();
  if (/\.xls[xmb]?$|\.csv$|\.ods$/.test(name)) return 'excel';
  if (/\.docx?$|\.rtf$|\.odt$/.test(name)) return 'word';
  if (/\.pptx?$|\.ppsx?$|\.odp$/.test(name)) return 'powerpoint';
  if (ftype.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp|svg|ico)$/.test(name)) return 'image';
  if (ftype === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (ftype.startsWith('video/') || /\.(mp4|webm|ogg|mov|avi|mkv)$/.test(name)) return 'video';
  if (ftype.startsWith('audio/') || /\.(mp3|wav|flac|aac|m4a|ogg)$/.test(name)) return 'audio';
  if (ftype.startsWith('text/') || /\.(txt|md|log|json|xml|html|htm|css|js|ts|vue|java|py|c|cpp|h|go|rs|php|sh|bat|ps1|yml|yaml|ini|conf)$/.test(name)) return 'text';
  return 'unknown';
};
const canPreview = (row) => !!row && !row.is_text && !row.is_folder && detectPreviewType(row) !== 'unknown';
const openInNewTab = (url) => { try { window.open(url, '_blank'); } catch (e) { ElMessage.warning('无法打开新窗口'); } };
const activeSheetChanged = (v) => {
  const t = previewData.sheetTabs.find(x => x.name === v);
  if (t) previewData.activeSheetData = t.data || [];
};
const fetchText = async (row) => {
  try { const r = await getTextContent(row.id); return r.content || ''; } catch (e) { return ''; }
};
const fetchExcel = async (row) => {
  const url = `/api/files/${row.id}/raw`;
  const buf = await fetch(url, { credentials: 'include' }).then(res => res.arrayBuffer());
  const wb = XLSX.read(buf, { type: 'array' });
  const names = wb.SheetNames || [];
  return names.map(name => {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const first = aoa[0] || [];
    const rows = aoa.slice(1).map(r => {
      const o = {};
      for (let i = 0; i < first.length; i++) {
        const key = (first[i] !== undefined && first[i] !== null && String(first[i]).trim() !== '') ? String(first[i]) : ('列' + (i + 1));
        o[key] = (r && r[i] !== undefined) ? r[i] : '';
      }
      return o;
    });
    return { name, headers: first, data: rows };
  });
};
const fetchWord = async (row) => {
  const url = `/api/files/${row.id}/raw`;
  const buf = await fetch(url, { credentials: 'include' }).then(res => res.arrayBuffer());
  const r = await mammoth.convertToHtml({ arrayBuffer: buf });
  return { html: (r && r.value) || '', messages: (r && r.messages) || [] };
};
const copyTextPreview = async () => {
  try { await navigator.clipboard.writeText(previewData.textContent || ''); ElMessage.success('已复制'); }
  catch (e) { ElMessage.error('复制失败'); }
};
const previewRow = async (row) => {
  previewData.id = row.id; previewData.name = row.original_name || '';
  previewData.size = row.file_size || 0; previewData.file_type = row.file_type || '';
  previewData.url = ''; previewData.textContent = ''; previewData.row = row;
  previewData.htmlContent = ''; previewData.sheetTabs = []; previewData.activeSheet = '';
  previewData.activeSheetData = []; previewData.errMsg = '';
  const ptype = detectPreviewType(row); previewData.type = ptype;
  previewDialog.value = true; await nextTick();
  try {
    previewData.url = `/api/files/${row.id}/raw`;
    if (ptype === 'text') {
      previewData.textContent = await fetchText(row) || '';
    } else if (ptype === 'excel') {
      try {
        const sheets = await fetchExcel(row);
        if (sheets && sheets.length) {
          previewData.sheetTabs = sheets;
          previewData.activeSheet = sheets[0].name;
          previewData.activeSheetData = sheets[0].data || [];
        }
      } catch (e) { previewData.errMsg = 'Excel 解析失败：' + e.message; }
    } else if (ptype === 'word') {
      try {
        const res = await fetchWord(row);
        if (res) {
          previewData.htmlContent = res.html;
          if (Array.isArray(res.messages)) {
            const msgs = res.messages.map(m => (m && m.message) ? m.message : '').filter(Boolean);
            if (msgs.length) previewData.errMsg = msgs.slice(0, 3).join('；');
          }
        } else previewData.errMsg = 'Word 解析库未加载';
      } catch (e) { previewData.errMsg = 'Word 解析失败：' + e.message; }
    } else if (ptype === 'powerpoint') {
      previewData.errMsg = '当前浏览器端对 PPT 的原生解析支持有限，建议下载后查看';
    }
  } catch (e) { ElMessage.error('预览失败：' + (e.message || '')); }
};

/* ---------------- 下载 ---------------- */
const downloadRow = (row) => {
  if (row.is_folder) return downloadAllFolder(row);
  if (row.is_text) {
    getTextContent(row.id).then(r => {
      downloadText({ title: r.title || row.original_name, content: r.content || '' });
    }).catch(() => downloadText(row));
    return;
  }
  downloadFile(row.id);
};

/* ---------------- 编辑/删除 ---------------- */
const editDialog = ref(false); const editFormRef = ref(null);
const editForm = reactive({ id: null, original_name: '', category_id: '', tags: '', description: '' });
const openEdit = (row) => {
  if (row.is_text) return openTextDialog(row);
  Object.assign(editForm, {
    id: row.id, original_name: row.original_name,
    category_id: String(row.category_id || ''),
    tags: row.tags || '', description: row.description || ''
  });
  editDialog.value = true;
};
const submitEdit = async () => {
  submitting.value = true;
  try {
    await updateFile(editForm.id, { ...editForm });
    ElMessage.success('更新成功');
    editDialog.value = false;
    await load();
  } finally { submitting.value = false; }
};
const delRow = async (row) => {
  const label = row.is_text ? '文字记录' : (row.is_folder ? '文件夹包' : '文件');
  await ElMessageBox.confirm(`确定要删除该${label}「${row.original_name}」吗？`, '提示', { type: 'warning' }).catch(() => { throw 1; });
  await deleteFile(row.id);
  ElMessage.success('删除成功');
  selectedRows.value = [];
  await load();
};
const batchDel = async () => {
  const rows = selectedRows.value;
  if (!rows || !rows.length) return ElMessage.warning('请先勾选');
  const folderCount = rows.filter(r => r.is_folder).length;
  const textCount = rows.filter(r => r.is_text).length;
  const fileCount = rows.length - folderCount - textCount;
  let tip = `确定要删除选中的 ${rows.length} 条记录吗？`;
  const parts = [];
  if (fileCount) parts.push(fileCount + ' 个文件');
  if (folderCount) parts.push(folderCount + ' 个文件夹包');
  if (textCount) parts.push(textCount + ' 条文字记录');
  if (parts.length) tip += `\n（含 ${parts.join('、')}）`;
  tip += `\n\n该操作不可撤销！`;
  await ElMessageBox.confirm(tip, '批量删除确认', { type: 'error', confirmButtonText: '确定删除', cancelButtonText: '取消' }).catch(() => { throw 1; });
  submitting.value = true;
  try {
    const r = await batchDeleteFiles(rows.map(x => x.id));
    ElMessage.success(r ? r.message : '删除完成');
    selectedRows.value = []; await load();
  } finally { submitting.value = false; }
};

let unwatchFkw = null;
onMounted(async () => {
  await loadCategories();
  await load();
  if (folderViewData) {
    // simple watcher via polling? use proxy instead: wrap with reactive timer
  }
  // watch folderViewData.fkw
  const orig = folderViewData;
  let lastKw = '';
  const checkKw = () => {
    if (orig.fkw !== lastKw) { lastKw = orig.fkw; onFkwWatch(); }
  };
  unwatchFkw = setInterval(checkKw, 180);
});
onBeforeUnmount(() => { if (unwatchFkw) clearInterval(unwatchFkw); });
</script>

<style scoped>
.page-container{padding:0}
.page-header{margin-bottom:16px}
.page-header h2{margin:0;font-size:20px}
.card-header{display:flex;justify-content:space-between;align-items:center}
.custom-tree-node{flex:1;display:flex;align-items:center;justify-content:space-between;padding-right:8px}
.custom-tree-node .label{font-size:14px}
.toolbar{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px}
.toolbar-left,.toolbar-right{display:flex;gap:8px;flex-wrap:wrap}
.file-name-cell{line-height:1.5}
.file-name{font-size:14px;color:#303133;word-break:break-all}
.file-path{margin-top:4px;font-size:12px;color:#909399}
.word-count-tip{font-size:12px;color:#909399;margin-bottom:6px;text-align:right}
.view-word-meta{margin-bottom:12px;padding:8px 12px;background:#f5f7fa;border-radius:4px;display:flex;gap:16px;align-items:center;font-size:13px;color:#606266}
.view-word-content{background:#fafafa;padding:18px;border:1px solid #ebeef5;border-radius:6px;white-space:pre;max-height:60vh;overflow:auto;font-family:Consolas,Monaco,'Courier New',monospace;line-height:1.6}
.view-word-content.wrap{white-space:pre-wrap;word-break:break-all}
.preview-container{display:flex;flex-direction:column;min-height:400px}
.preview-header{padding:12px 0;border-bottom:1px solid #ebeef5;margin-bottom:14px}
.preview-meta{color:#606266;font-size:13px;margin-right:18px}
.preview-body{flex:1;min-height:400px;display:flex;justify-content:center;align-items:center}
.preview-image-wrap{max-width:100%;max-height:60vh;text-align:center}
.preview-image{max-width:100%;max-height:60vh;box-shadow:0 2px 12px 0 rgba(0,0,0,.1);border-radius:4px}
.preview-iframe-wrap{width:100%;height:65vh}
.preview-iframe{width:100%;height:100%;border:1px solid #ebeef5;border-radius:4px;background:#fff}
.preview-text-wrap{width:100%;border:1px solid #ebeef5;border-radius:4px;background:#fafafa}
.preview-text-toolbar{padding:8px 12px;background:#fff;border-bottom:1px solid #ebeef5;display:flex;align-items:center;gap:12px}
.preview-text-toolbar .text-count{margin-left:auto;color:#909399;font-size:12px}
.preview-text{margin:0;padding:14px;font-family:Consolas,Monaco,'Courier New',monospace;font-size:13px;line-height:1.6;max-height:55vh;overflow:auto;white-space:pre}
.preview-text.wrap{white-space:pre-wrap;word-break:break-all}
.preview-media-wrap{width:100%;text-align:center;background:#000;border-radius:6px;padding:20px}
.preview-media{max-width:100%;max-height:60vh;border-radius:4px;background:#000}
.preview-audio{width:80%;margin-top:16px}
.preview-audio-icon{margin-bottom:16px}
.preview-unsupported{text-align:center;padding:60px 20px;color:#909399}
.preview-unsupported p{margin:10px 0;font-size:15px;color:#606266}
.preview-unsupported .tip{font-size:13px;color:#909399;margin-bottom:24px}
.empty-tip-box{padding:30px 0}
.preview-excel-wrap{width:100%}
.excel-sheet-tabs{display:flex;align-items:center;gap:14px;margin-bottom:12px;padding:8px 10px;background:#fafafa;border-radius:4px;border:1px solid #ebeef5}
.excel-sheet-tabs .sheet-count-tip{color:#909399;font-size:12px;margin-left:auto}
.preview-excel-table :deep(.el-table td),.preview-excel-table :deep(.el-table th){font-size:12px;padding:4px 8px}
.preview-word-wrap{width:100%;background:#fff;border:1px solid #ebeef5;border-radius:4px;padding:0}
.preview-word-body{padding:32px 40px;max-height:60vh;overflow:auto;line-height:1.8;color:#303133;font-family:"Microsoft YaHei","Segoe UI",Arial,sans-serif}
.preview-word-body p{margin:8px 0}
.preview-word-body h1,.preview-word-body h2,.preview-word-body h3,.preview-word-body h4{margin:16px 0 8px;font-weight:600}
.preview-word-body table{border-collapse:collapse;margin:8px 0}
.preview-word-body table td,.preview-word-body table th{border:1px solid #dcdfe6;padding:4px 8px}
.preview-word-body img{max-width:100%;height:auto}
:deep(.preview-dialog .el-dialog__body){padding:0 20px 20px}
</style>
