import type {
  AttendanceRecord,
  Lecture,
  ProfileChangeRequest,
  SecurityEvent,
  SystemSettings,
  UserProfile,
  WhitelistStudent,
} from './index';

export interface AppState {
  whitelist: WhitelistStudent[];
  users: UserProfile[];
  lectures: Lecture[];
  attendance: AttendanceRecord[];
  changeRequests: ProfileChangeRequest[];
  securityEvents: SecurityEvent[];
  settings: SystemSettings;
}
