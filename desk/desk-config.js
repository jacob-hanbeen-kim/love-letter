// 본부 데스크 설정: 항목 이름, 규칙, 팁 문구는 여기서만 고치면 됩니다.
// id는 저장된 기록과 연결되니 게임 중에는 바꾸지 마세요 (영문 소문자·숫자·_ 만).
// type: 'check'(기본, 네모 칸) 또는 'count'(− 숫자 + 카운터)
// auto: 게임 진행(admin)의 단계가 이 값 이상이면 자동으로 체크된 것으로 보여 줌 (1 분류 완료, 2 수신인 확인, 3 배달 완료)
// rules: "받으면 → 준다" 버튼. 누르면 items의 칸들이 한 번에 체크되고 로그 한 줄이 남습니다.
window.DESK = {
  STAFF: ['국장', '진행 1', '진행 2', '본부 1', '본부 2', '본부 3', '본부 4'],
  STAMPS: 175, // 우표 전체 재고
  DEPTS: ['A 분류과', 'B 소포과', 'C 등기과', 'D 전보과', 'E 국제우편과', 'F 우표과', 'G 사서함과', 'H 집배과', 'I 반송과', 'J 특급우편과'],
  SECTIONS: [
    {id: 'p1', name: 'Phase 1', color: '#8a2435',
      items: [
        {id: 'p1_mis', label: '오배송 봉투 받음', short: '오배송 받음'},
        {id: 'p1_reply', label: '회신 우편 줌', short: '회신 줌'},
        {id: 'p1_photo', label: '분실물 사진 교환', short: '사진 교환', type: 'count', tip: '진행 2'},
        {id: 'p1_receipt', label: '영수증 쪽지 줌', short: '영수증', type: 'count'},
        {id: 'p1_done', label: 'Phase 1 완료', short: 'P1 완료', auto: 1}],
      rules: [
        {id: 'r_mis', label: '오배송 봉투 받음 → 회신 우편 줌', items: ['p1_mis', 'p1_reply'],
          tip: '받은 오배송 봉투는 본부 우편함에 넣기. 회신 우편 라벨엔 그룹 번호만 있음. 부서 이름을 말해주지 마세요.'}]},
    {id: 'p2', name: 'Phase 2', color: '#2c4566',
      items: [
        {id: 'p2_spare', label: '예비 우편 줌 (종이 전보·종이 배달 편지)', short: '예비 우편', tip: '휴대폰이 안 될 때만'},
        {id: 'p2_unlock', label: '전보 수신기 잠금 해제 번호 알려줌', short: '잠금 번호', type: 'count'},
        {id: 'p2_done', label: 'Phase 2 완료', short: 'P2 완료', auto: 2}],
      rules: []},
    {id: 'p3', name: 'Phase 3', color: '#3f5f3a',
      items: [
        {id: 'p3_weight', label: '소포 무게 맞음', short: '무게 맞음'},
        {id: 'p3_receipt', label: '소포 접수증 줌', short: '접수증'},
        {id: 'p3_box', label: '사서함 번호 맞음', short: '사서함 맞음'},
        {id: 'p3_mail', label: '사서함 우편물 봉투(금색 라벨) 줌', short: '사서함 봉투'},
        {id: 'p3_card', label: '마지막 기록 카드 맞음', short: '기록 카드'},
        {id: 'p3_piece', label: '편지 보드 조각 줌', short: '보드 조각'},
        {id: 'p3_done', label: 'Phase 3 완료', short: 'P3 완료', auto: 3}],
      rules: [
        {id: 'r_weight', label: '소포 무게 맞음 → 소포 접수증 줌', items: ['p3_weight', 'p3_receipt']},
        {id: 'r_box', label: '사서함 번호 맞음 → 사서함 우편물 봉투 줌', items: ['p3_box', 'p3_mail']},
        {id: 'r_card', label: '마지막 기록 카드 맞음 → 편지 보드 조각 줌', items: ['p3_card', 'p3_piece']}]},
    {id: 'end', name: '엔딩', color: '#8f6a22',
      items: [
        {id: 'e_board', label: '편지 보드 조각 붙임', short: '조각 붙임'},
        {id: 'e_env', label: '개인 봉투 나눠줌', short: '개인 봉투'}],
      rules: []},
    {id: 'all', name: '게임 내내', color: '#5b4a3a',
      items: [
        {id: 'stamp', label: '우표 (+ 줌 / − 받음)', short: '우표', type: 'count'},
        {id: 'card1', label: '특급: 초성 전보', short: '초성'}, // 특급 우편 카드 4종 (기획서 준비물 목록)
        {id: 'card2', label: '특급: 긴급 전보', short: '긴급'},
        {id: 'card3', label: '특급: 침묵의 우편번호', short: '침묵'},
        {id: 'card4', label: '특급: 소포 무게 맞추기', short: '무게'},
        {id: 'hint', label: '힌트 사용', short: '힌트', type: 'count'}],
      rules: []}],
  // 완료로 세는 칸 (요약 줄의 P1 7/10 같은 숫자)
  DONE: {p1: 'p1_done', p2: 'p2_done', p3: 'p3_done'}
};
