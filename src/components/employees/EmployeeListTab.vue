<script setup lang="ts">
import { ref, watch } from 'vue'
import { Check, Pencil, Trash2, X } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  CUSTOM_ROLE_KEY,
  ROLE_PRESETS,
  formatRole,
  formatRoleSaveError,
  isGroomerRole,
  resolveRole,
  type Employee,
} from '@/utils/employeeFormat'

const props = defineProps<{
  employees: Employee[]
  branchId: string
  branchName: string
  showAddForm: boolean
}>()

const emit = defineEmits<{
  (e: 'update:showAddForm', value: boolean): void
  (e: 'saved'): void
  (e: 'error', message: string): void
}>()

const newName = ref('')
const newRolePreset = ref<string>('groomer')
const newCustomRole = ref('')
const newPhone = ref('')
const saving = ref(false)

const editingId = ref<string | null>(null)
const editName = ref('')
const editRolePreset = ref<string>('groomer')
const editCustomRole = ref('')
const editPhone = ref('')
const editIsActive = ref(true)
const savingEdit = ref(false)

watch(
  () => props.branchId,
  () => {
    editingId.value = null
    emit('update:showAddForm', false)
  }
)

const resetAddForm = () => {
  newName.value = ''
  newRolePreset.value = 'groomer'
  newCustomRole.value = ''
  newPhone.value = ''
}

const handleAddEmployee = async () => {
  const name = newName.value.trim()
  const role = resolveRole(newRolePreset.value, newCustomRole.value)
  if (!name) {
    emit('error', 'Nama karyawan wajib diisi.')
    return
  }
  if (!role) {
    emit('error', 'Role karyawan wajib diisi.')
    return
  }
  saving.value = true
  emit('error', '')
  try {
    const { error } = await supabase.from('employees').insert({
      branch_id: props.branchId,
      name,
      role,
      phone: newPhone.value.trim() || null,
      is_active: true,
    })
    if (error) throw error
    resetAddForm()
    emit('update:showAddForm', false)
    emit('saved')
  } catch (err) {
    emit('error', formatRoleSaveError(err))
  } finally {
    saving.value = false
  }
}

const startEdit = (emp: Employee) => {
  editingId.value = emp.id
  editName.value = emp.name
  const lower = (emp.role || '').trim().toLowerCase()
  const matched = ROLE_PRESETS.find((p) => p.value === lower)
  if (matched) {
    editRolePreset.value = matched.value
    editCustomRole.value = ''
  } else {
    editRolePreset.value = CUSTOM_ROLE_KEY
    editCustomRole.value = emp.role || ''
  }
  editPhone.value = emp.phone || ''
  editIsActive.value = emp.is_active
}

const cancelEdit = () => {
  editingId.value = null
}

const saveEdit = async (emp: Employee) => {
  const name = editName.value.trim()
  const role = resolveRole(editRolePreset.value, editCustomRole.value)
  if (!name || !role) {
    emit('error', 'Nama dan role tidak boleh kosong.')
    return
  }
  savingEdit.value = true
  emit('error', '')
  try {
    const { error } = await supabase
      .from('employees')
      .update({
        name,
        role,
        phone: editPhone.value.trim() || null,
        is_active: editIsActive.value,
      })
      .eq('id', emp.id)
      .eq('branch_id', props.branchId)
    if (error) throw error
    editingId.value = null
    emit('saved')
  } catch (err) {
    emit('error', formatRoleSaveError(err))
  } finally {
    savingEdit.value = false
  }
}

const handleDeleteEmployee = async (emp: Employee) => {
  if (
    !window.confirm(
      `Hapus karyawan "${emp.name}"? Jika masih punya riwayat komisi, lebih aman ubah status menjadi Nonaktif lewat Edit.`
    )
  ) {
    return
  }
  emit('error', '')
  const { error } = await supabase
    .from('employees')
    .delete()
    .eq('id', emp.id)
    .eq('branch_id', props.branchId)
  if (error) {
    emit('error', error.message)
    return
  }
  emit('saved')
}
</script>

<template>
  <div class="space-y-4">
    <Card v-if="showAddForm">
      <CardHeader class="pb-2">
        <CardTitle class="text-base">
          Tambah Karyawan Baru ({{ branchName }})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start"
          @submit.prevent="handleAddEmployee"
        >
          <div class="space-y-1">
            <label class="text-xs font-medium">Nama</label>
            <Input v-model="newName" required placeholder="Contoh: Budi" />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">Role</label>
            <select
              v-model="newRolePreset"
              class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option
                v-for="r in ROLE_PRESETS"
                :key="r.value"
                :value="r.value"
              >
                {{ r.label }}
              </option>
              <option :value="CUSTOM_ROLE_KEY">Isi sendiri (bebas)...</option>
            </select>
            <div v-if="newRolePreset === CUSTOM_ROLE_KEY" class="space-y-1 pt-1">
              <Input
                v-model="newCustomRole"
                required
                placeholder="Contoh: Groomer Senior / Kurir"
                class="h-8 text-xs"
              />
              <p class="text-[10px] text-muted-foreground">
                Sertakan kata "groomer" agar masuk daftar utama groomer POS.
              </p>
            </div>
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium">No. HP (opsional)</label>
            <Input v-model="newPhone" placeholder="08..." />
          </div>
          <div class="flex gap-2 sm:pt-5">
            <Button type="submit" :disabled="saving">
              {{ saving ? '...' : 'Simpan' }}
            </Button>
            <Button
              type="button"
              variant="outline"
              @click="emit('update:showAddForm', false)"
            >
              Batal
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <Card>
      <CardContent class="pt-4 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>No. HP</TableHead>
              <TableHead>Login</TableHead>
              <TableHead>Status</TableHead>
              <TableHead class="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="emp in employees" :key="emp.id">
              <template v-if="editingId === emp.id">
                <TableCell>
                  <Input
                    v-model="editName"
                    class="h-8 text-xs min-w-[120px]"
                    placeholder="Nama"
                  />
                </TableCell>
                <TableCell class="space-y-1 min-w-[150px]">
                  <select
                    v-model="editRolePreset"
                    class="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option
                      v-for="r in ROLE_PRESETS"
                      :key="r.value"
                      :value="r.value"
                    >
                      {{ r.label }}
                    </option>
                    <option :value="CUSTOM_ROLE_KEY">
                      Isi sendiri (bebas)...
                    </option>
                  </select>
                  <Input
                    v-if="editRolePreset === CUSTOM_ROLE_KEY"
                    v-model="editCustomRole"
                    class="h-7 text-xs"
                    placeholder="Role bebas..."
                  />
                </TableCell>
                <TableCell>
                  <Input
                    v-model="editPhone"
                    class="h-8 text-xs min-w-[110px]"
                    placeholder="08..."
                  />
                </TableCell>
                <TableCell>
                  <span class="text-xs text-muted-foreground">{{ emp.auth_user_id ? (emp.email || 'Terhubung') : 'Belum' }}</span>
                </TableCell>
                <TableCell>
                  <select
                    v-model="editIsActive"
                    class="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option :value="true">Aktif</option>
                    <option :value="false">Nonaktif</option>
                  </select>
                </TableCell>
                <TableCell class="text-right whitespace-nowrap space-x-1">
                  <Button
                    size="sm"
                    variant="outline"
                    class="h-7 px-2"
                    :disabled="savingEdit"
                    @click="saveEdit(emp)"
                  >
                    <Check class="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    class="h-7 px-2"
                    @click="cancelEdit"
                  >
                    <X class="h-3.5 w-3.5" />
                  </Button>
                </TableCell>
              </template>
              <template v-else>
                <TableCell class="font-medium">{{ emp.name }}</TableCell>
                <TableCell>
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <Badge
                      variant="secondary"
                      :class="
                        isGroomerRole(emp.role)
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : ''
                      "
                    >
                      {{ formatRole(emp.role) }}
                    </Badge>
                    <span
                      v-if="isGroomerRole(emp.role)"
                      class="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium"
                    >
                      Groomer POS
                    </span>
                  </div>
                </TableCell>
                <TableCell class="text-sm text-muted-foreground">
                  {{ emp.phone || '-' }}
                </TableCell>
                <TableCell>
                  <div class="space-y-0.5">
                    <Badge variant="secondary" :class="emp.auth_user_id ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]' : 'text-[10px] opacity-60'">
                      {{ emp.auth_user_id ? 'Aktif' : 'Belum' }}
                    </Badge>
                    <p v-if="emp.email" class="text-[10px] text-muted-foreground break-all">{{ emp.email }}</p>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge
                    variant="secondary"
                    :class="
                      emp.is_active ? 'text-[11px]' : 'text-[11px] opacity-60'
                    "
                  >
                    {{ emp.is_active ? 'Aktif' : 'Nonaktif' }}
                  </Badge>
                </TableCell>
                <TableCell class="text-right whitespace-nowrap space-x-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    class="h-8 px-2"
                    @click="startEdit(emp)"
                  >
                    <Pencil class="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    class="h-8 px-2 text-destructive hover:text-destructive"
                    @click="handleDeleteEmployee(emp)"
                  >
                    <Trash2 class="h-4 w-4" />
                  </Button>
                </TableCell>
              </template>
            </TableRow>
            <TableRow v-if="employees.length === 0">
              <TableCell
                colspan="6"
                class="text-center py-8 text-sm text-muted-foreground"
              >
                Belum ada data karyawan di <b>{{ branchName }}</b>.
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  </div>
</template>