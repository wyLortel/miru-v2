import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  //dialect	사용할 데이터베이스의 SQL 방언
  dialect: 'sqlite',
  //테이블 구조를 정의하는 파일 위치
  schema: './src/db/schema.ts',
  //Migration 및 관련 메타데이터를 저장하는 위치
  out: './drizzle',
})
