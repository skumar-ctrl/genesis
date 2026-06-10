import axios from 'axios';

export async function fetchUser(id: string): Promise<unknown> {
  const response = await axios.get(`https://api.example.com/users/${id}`);
  return response.data;
}
