-- 학생이 옮긴 칸 초안의 흔적(#127, 2027-01-02 우영). 더하기만 한다(DC-22).
-- NULL = 옮긴 적 없음. 처음 옮길 때 교수님이 담았던 칸을 한 번만 적는다.
-- slot_key와 다르면 학생이 옮긴 문장이라 비추기 단계의 근거로 세지 않는다(BR-416). 글이 아니라 칸 키다.
ALTER TABLE slot_drafts ADD COLUMN first_slot_key TEXT
  CHECK (first_slot_key IS NULL OR (first_slot_key <> '' AND first_slot_key NOT GLOB '*[^a-z0-9_]*'));
