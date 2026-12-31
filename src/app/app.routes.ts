import { Routes } from '@angular/router';
import { MasterPage } from './master-page';
import { StudentDashboard } from './student-dashboard';
import { TeacherDashboard } from './teacher-dashboard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: MasterPage },
  { path: 'student', component: StudentDashboard },
  { path: 'teacher', component: TeacherDashboard },
  { path: '**', redirectTo: '' },
];
