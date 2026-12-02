import { z } from 'zod'

import { ROLES } from '../../db/schema.js'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../lib/password.js'
import { isValidLoginId } from './auth.service.js'

export const NewPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Mật khẩu cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`)
  .max(PASSWORD_MAX_LENGTH)

export const LoginBody = z.object({
  email: z.string().trim().max(254),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
})

export const ChangePasswordBody = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: NewPassword,
})

export const CreateUserBody = z.object({
  /** Email or username (see isValidLoginId). */
  email: z
    .string()
    .trim()
    .refine(isValidLoginId, 'Email hoặc tên đăng nhập không hợp lệ (tên đăng nhập: 3–32 ký tự a-z, 0-9, . _ -).'),
  name: z.string().trim().min(1).max(100),
  password: NewPassword.optional(),
  role: z.enum(ROLES).optional(),
})
