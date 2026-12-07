import { Injectable } from '@angular/core';
import Dexie, { Table } from 'dexie';
import { Student } from '../app';

export interface OutboxItem {
  id?: number;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  studentId: string;
  payload?: Student;
  createdAt: number;
}

@Injectable({
  providedIn: 'root',
})
export class DbService extends Dexie {
  students!: Table<Student, string>;
  outbox!: Table<OutboxItem, number>;

  constructor() {
    super('StudentManagementDB');
    this.version(1).stores({
      students: 'id, last_name, email, synced',
      outbox: '++id, action, studentId, createdAt',
    });
  }
}
